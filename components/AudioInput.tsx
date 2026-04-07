
import React, { useState, useRef, useCallback } from 'react';
import type { AudioInputMode } from '../types';
import { MicIcon, UploadIcon, StopIcon } from './Icons';
import { createTranscriptionSession } from '../services/geminiService';
import { encode, resampleAudioBuffer, float32ToInt16 } from '../utils/audioUtils';
import type { LiveSession, Blob as GeminiBlob, LiveServerMessage } from '@google/genai';

interface AudioInputProps {
  onTranscriptionComplete: (text: string) => void;
  setAppError: (error: string | null) => void;
  disabled: boolean;
}

const RECORDING_LIMIT_MS = 5 * 60 * 1000;
const RECORDING_LIMIT_SEC = 300;

const formatTime = (seconds: number): string => {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
};

const AudioInput: React.FC<AudioInputProps> = ({ onTranscriptionComplete, setAppError, disabled }) => {
  const [mode, setMode] = useState<AudioInputMode>('record');
  const [status, setStatus] = useState<'idle' | 'recording' | 'processing'>('idle');
  const [file, setFile] = useState<File | null>(null);
  const [remainingTime, setRemainingTime] = useState<number | null>(null);
  
  const sessionPromiseRef = useRef<Promise<LiveSession> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);
  const mediaStreamSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const transcriptionRef = useRef<string>('');
  const recordingTimeoutRef = useRef<number | null>(null);
  const timerIntervalRef = useRef<number | null>(null);

  const cleanupTimers = useCallback(() => {
    if (recordingTimeoutRef.current) {
      clearTimeout(recordingTimeoutRef.current);
      recordingTimeoutRef.current = null;
    }
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    setRemainingTime(null);
  }, []);

  const cleanup = useCallback(() => {
    cleanupTimers();
    scriptProcessorRef.current?.disconnect();
    scriptProcessorRef.current = null;
    mediaStreamSourceRef.current?.disconnect();
    mediaStreamSourceRef.current = null;
    audioContextRef.current?.close().catch(console.error);
    audioContextRef.current = null;
    sessionPromiseRef.current?.then(session => session.close()).catch(console.error);
    sessionPromiseRef.current = null;
  }, [cleanupTimers]);
  
  const handleSessionMessage = (message: LiveServerMessage) => {
    if (message.serverContent?.inputTranscription) {
      transcriptionRef.current += message.serverContent.inputTranscription.text;
    }
    if (message.serverContent?.turnComplete) {
      onTranscriptionComplete(transcriptionRef.current);
      setStatus('idle');
      cleanup();
    }
  };
  
  const handleSessionError = (e: ErrorEvent) => {
    console.error("Session error:", e);
    setAppError("Transcription session error. Please try again.");
    setStatus('idle');
    cleanup();
  };
  
  const handleSessionClose = (e: CloseEvent) => {
    console.log("Session closed.");
    if (status !== 'idle') { // If closed unexpectedly
       onTranscriptionComplete(transcriptionRef.current); // Send whatever we have
       setStatus('idle');
    }
    cleanup();
  };

  const startRecording = async () => {
    setAppError(null);
    setStatus('recording');
    transcriptionRef.current = '';

    try {
      sessionPromiseRef.current = createTranscriptionSession({
        onMessage: handleSessionMessage,
        onError: handleSessionError,
        onClose: handleSessionClose,
      });

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      mediaStreamSourceRef.current = audioContextRef.current.createMediaStreamSource(stream);
      scriptProcessorRef.current = audioContextRef.current.createScriptProcessor(4096, 1, 1);
      
      scriptProcessorRef.current.onaudioprocess = (audioProcessingEvent) => {
        const inputData = audioProcessingEvent.inputBuffer.getChannelData(0);
        const int16 = float32ToInt16(inputData);
        const pcmBlob: GeminiBlob = {
          data: encode(new Uint8Array(int16.buffer)),
          mimeType: 'audio/pcm;rate=16000',
        };
        sessionPromiseRef.current?.then((session) => {
          session.sendRealtimeInput({ media: pcmBlob });
        });
      };
      
      mediaStreamSourceRef.current.connect(scriptProcessorRef.current);
      scriptProcessorRef.current.connect(audioContextRef.current.destination);

      cleanupTimers(); // Clear any previous timers just in case
      recordingTimeoutRef.current = window.setTimeout(() => {
        setAppError("Recording stopped automatically after 5 minutes.");
        stopRecording();
      }, RECORDING_LIMIT_MS);

      const recordingDeadline = Date.now() + RECORDING_LIMIT_MS;
      setRemainingTime(RECORDING_LIMIT_SEC);
      timerIntervalRef.current = window.setInterval(() => {
        const timeLeft = Math.round((recordingDeadline - Date.now()) / 1000);
        setRemainingTime(Math.max(0, timeLeft));
        if (timeLeft <= 0) {
            clearInterval(timerIntervalRef.current!);
            timerIntervalRef.current = null;
        }
      }, 1000);

    } catch (error) {
      console.error("Failed to start recording:", error);
      setAppError("Could not access microphone. Please check permissions.");
      setStatus('idle');
      cleanup();
    }
  };

  const stopRecording = () => {
    cleanupTimers();
    mediaStreamSourceRef.current?.mediaStream.getTracks().forEach(track => track.stop());
    sessionPromiseRef.current?.then(s => s.close());
    // The onclose/turnComplete handlers will do the final cleanup and state setting
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      onTranscriptionComplete('');
    }
  };

  const processFile = async () => {
    if (!file) return;
    setAppError(null);
    setStatus('processing');
    transcriptionRef.current = '';

    try {
        const arrayBuffer = await file.arrayBuffer();
        const tempAudioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
        const decodedAudio = await tempAudioContext.decodeAudioData(arrayBuffer);
        const resampledAudio = await resampleAudioBuffer(decodedAudio, 16000);
        await tempAudioContext.close();

        sessionPromiseRef.current = createTranscriptionSession({
            onMessage: handleSessionMessage,
            onError: handleSessionError,
            onClose: handleSessionClose
        });

        const session = await sessionPromiseRef.current;
        const pcmData = resampledAudio.getChannelData(0); // Assuming mono
        const chunkSize = 4096;
        for (let i = 0; i < pcmData.length; i += chunkSize) {
            const chunk = pcmData.slice(i, i + chunkSize);
            const int16 = float32ToInt16(chunk);
            const pcmBlob: GeminiBlob = {
              data: encode(new Uint8Array(int16.buffer)),
              mimeType: 'audio/pcm;rate=16000',
            };
            session.sendRealtimeInput({ media: pcmBlob });
            await new Promise(resolve => setTimeout(resolve, 100)); // Pacing
        }
        session.close();

    } catch (error) {
        console.error("Failed to process file:", error);
        setAppError("Failed to process the audio file. It might be corrupted or in an unsupported format.");
        setStatus('idle');
        cleanup();
    }
  };
  
  const isBusy = status !== 'idle' || disabled;

  return (
    <div className="w-full p-4 border-2 border-dashed border-gray-600 rounded-lg">
      <h3 className="text-sm font-medium text-gray-300 mb-3">2. Provide Source Speech (Voice 2)</h3>
      <div className="flex border border-gray-600 rounded-lg overflow-hidden w-min mx-auto mb-4">
        <button onClick={() => setMode('record')} className={`px-4 py-2 text-sm font-medium flex items-center gap-2 ${mode === 'record' ? 'bg-blue-600 text-white' : 'bg-gray-700 hover:bg-gray-600'}`} disabled={isBusy}>
          <MicIcon className="w-4 h-4" /> Record
        </button>
        <button onClick={() => setMode('upload')} className={`px-4 py-2 text-sm font-medium flex items-center gap-2 ${mode === 'upload' ? 'bg-blue-600 text-white' : 'bg-gray-700 hover:bg-gray-600'}`} disabled={isBusy}>
          <UploadIcon className="w-4 h-4" /> Upload
        </button>
      </div>

      <div className="text-center">
        {mode === 'record' && (
          <div className="flex flex-col items-center gap-4">
            {status === 'recording' ? (
               <button onClick={stopRecording} className="flex items-center gap-2 px-6 py-3 bg-red-600 text-white font-semibold rounded-full shadow-lg hover:bg-red-700 transition-colors">
                <StopIcon className="w-6 h-6" /> Stop Recording
              </button>
            ) : (
              <button onClick={startRecording} disabled={isBusy} className="flex items-center gap-2 px-6 py-3 bg-green-600 text-white font-semibold rounded-full shadow-lg hover:bg-green-700 disabled:bg-gray-500 disabled:cursor-not-allowed transition-colors">
                <MicIcon className="w-6 h-6" /> Start Recording
              </button>
            )}
             <p className="text-sm text-gray-400 h-5">
              {status === 'recording' && remainingTime !== null 
                ? `Time remaining: ${formatTime(remainingTime)}` 
                : status === 'recording' ? 'Recording and transcribing...' 
                : 'Click to start recording (5 minute limit)'
              }
             </p>
          </div>
        )}
        {mode === 'upload' && (
           <div className="flex flex-col items-center gap-4">
              <label htmlFor="audio-upload" className={`cursor-pointer px-4 py-2 border border-gray-500 rounded-lg hover:bg-gray-700 ${isBusy ? 'opacity-50 cursor-not-allowed' : ''}`}>
                {file ? file.name : 'Choose an audio file'}
              </label>
              <input id="audio-upload" type="file" accept="audio/*" onChange={handleFileChange} className="hidden" disabled={isBusy} />
              {file && (
                <button onClick={processFile} disabled={isBusy} className="px-4 py-2 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 disabled:bg-gray-500 disabled:cursor-not-allowed transition-colors">
                    {status === 'processing' ? 'Processing...' : 'Process File for Transcription'}
                </button>
              )}
               <p className="text-sm text-gray-400 h-5">{status === 'processing' ? 'Processing and transcribing file...' : ' '}</p>
           </div>
        )}
      </div>
    </div>
  );
};

export default AudioInput;
