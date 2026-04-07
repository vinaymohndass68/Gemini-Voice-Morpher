import React, { useState, useEffect, useRef } from 'react';
import { decode, pcmToAudioBuffer } from '../utils/audioUtils';
import { PlayIcon } from './Icons';

interface AudioPlayerProps {
  base64Audio: string;
}

const AudioPlayer: React.FC<AudioPlayerProps> = ({ base64Audio }) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isDecoded, setIsDecoded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const audioBufferRef = useRef<AudioBuffer | null>(null);

  useEffect(() => {
    if (!audioContextRef.current) {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    }
    
    let isMounted = true;
    
    const decodeAudio = async () => {
      // Reset state for new audio
      setIsDecoded(false); 

      if (!base64Audio) {
          audioBufferRef.current = null;
          return;
      }
      try {
        setError(null);
        const decodedPcm = decode(base64Audio);
        if (decodedPcm.length === 0) {
            throw new Error("Received empty audio data from API.");
        }
        const buffer = await pcmToAudioBuffer(decodedPcm, audioContextRef.current!, 24000, 1);
        if (isMounted) {
          audioBufferRef.current = buffer;
          setIsDecoded(true); // Set state to re-render and enable button
        }
      } catch (e) {
        console.error("Failed to decode audio", e);
        if(isMounted) setError(e instanceof Error ? e.message : "Failed to decode audio data.");
        audioBufferRef.current = null;
      }
    };

    decodeAudio();
    
    return () => {
      isMounted = false;
      sourceRef.current?.stop();
    };
  }, [base64Audio]);

  const handlePlay = async () => {
    if (!audioBufferRef.current || !audioContextRef.current) return;

    try {
        if (audioContextRef.current.state === 'suspended') {
          await audioContextRef.current.resume();
        }

        if (sourceRef.current) {
            sourceRef.current.stop();
        }

        const newSource = audioContextRef.current.createBufferSource();
        newSource.buffer = audioBufferRef.current;
        newSource.connect(audioContextRef.current.destination);
        newSource.onended = () => setIsPlaying(false);
        newSource.start(0);
        
        sourceRef.current = newSource;
        setIsPlaying(true);
    } catch (e) {
        console.error("Failed to play audio", e);
        setError(e instanceof Error ? e.message : "Could not play audio.");
        setIsPlaying(false);
    }
  };

  if (error) {
    return <div className="text-red-400 text-center">{error}</div>
  }

  return (
    <button
      onClick={handlePlay}
      disabled={!isDecoded || isPlaying}
      className="flex items-center justify-center gap-2 px-4 py-2 bg-blue-600 text-white font-semibold rounded-lg shadow-md hover:bg-blue-700 disabled:bg-gray-500 disabled:cursor-not-allowed transition-colors"
    >
      <PlayIcon className="w-5 h-5" />
      {isPlaying ? 'Playing...' : 'Play Generated Speech'}
    </button>
  );
};

export default AudioPlayer;