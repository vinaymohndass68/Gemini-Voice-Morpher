
import React, { useState, useCallback } from 'react';
import { TTS_VOICES } from './constants';
import VoiceSelector from './components/VoiceSelector';
import AudioInput from './components/AudioInput';
import AudioPlayer from './components/AudioPlayer';
import { generateSpeech } from './services/geminiService';

const App: React.FC = () => {
  const [targetVoice, setTargetVoice] = useState<string>(TTS_VOICES[0].value);
  const [transcribedText, setTranscribedText] = useState<string>('');
  const [generatedAudio, setGeneratedAudio] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const handleTranscriptionComplete = useCallback((text: string) => {
    setTranscribedText(text);
    setGeneratedAudio(null); // Clear previous audio
  }, []);

  const handleGenerateClick = async () => {
    if (!transcribedText) {
      setError("No text to synthesize. Please provide speech first.");
      return;
    }
    setError(null);
    setIsLoading(true);
    setGeneratedAudio(null);

    try {
      const audioData = await generateSpeech(transcribedText, targetVoice);
      if (audioData) {
        setGeneratedAudio(audioData);
      } else {
        setError("Failed to generate speech. The API returned no audio data.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "An unknown error occurred during speech generation.");
    } finally {
      setIsLoading(false);
    }
  };

  const isGenerateDisabled = !transcribedText || isLoading;

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl mx-auto bg-gray-800 rounded-2xl shadow-2xl p-6 md:p-8 space-y-8">
        <header className="text-center">
          <h1 className="text-3xl md:text-4xl font-bold text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500">
            Gemini Voice Morpher
          </h1>
          <p className="text-gray-400 mt-2">
            Use the speech from one source, spoken in the voice of another.
          </p>
        </header>

        <main className="space-y-6">
          <VoiceSelector 
            selectedVoice={targetVoice} 
            onVoiceChange={setTargetVoice}
            disabled={isLoading}
          />
          
          <AudioInput 
            onTranscriptionComplete={handleTranscriptionComplete} 
            setAppError={setError}
            disabled={isLoading}
          />

          {transcribedText && (
            <div className="bg-gray-700 p-4 rounded-lg">
              <h3 className="font-semibold text-gray-300 mb-2">Transcribed Text:</h3>
              <p className="text-gray-200 italic">"{transcribedText}"</p>
            </div>
          )}

          <div className="flex justify-center">
            <button
              onClick={handleGenerateClick}
              disabled={isGenerateDisabled}
              className="px-8 py-3 bg-gradient-to-r from-purple-600 to-blue-600 text-white font-bold rounded-lg shadow-lg hover:shadow-xl transform hover:scale-105 transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed disabled:scale-100"
            >
              {isLoading ? 'Generating...' : 'Generate Speech'}
            </button>
          </div>

          {error && (
            <div className="bg-red-900/50 border border-red-700 text-red-300 px-4 py-3 rounded-lg text-center">
              <p>{error}</p>
            </div>
          )}
          
          {generatedAudio && !isLoading && (
            <div className="flex flex-col items-center gap-4 pt-4 border-t border-gray-700">
                <h3 className="font-semibold text-gray-300">Result:</h3>
                <AudioPlayer base64Audio={generatedAudio} />
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default App;
