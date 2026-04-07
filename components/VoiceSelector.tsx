
import React from 'react';
import { TTS_VOICES } from '../constants';
import type { TTSVoice } from '../types';

interface VoiceSelectorProps {
  selectedVoice: string;
  onVoiceChange: (voice: string) => void;
  disabled: boolean;
}

const VoiceSelector: React.FC<VoiceSelectorProps> = ({ selectedVoice, onVoiceChange, disabled }) => {
  return (
    <div className="w-full">
      <label htmlFor="voice-selector" className="block text-sm font-medium text-gray-300 mb-2">
        1. Select Target Voice (Voice 1)
      </label>
      <select
        id="voice-selector"
        value={selectedVoice}
        onChange={(e) => onVoiceChange(e.target.value)}
        disabled={disabled}
        className="block w-full bg-gray-700 border border-gray-600 rounded-lg shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 disabled:opacity-50"
      >
        {TTS_VOICES.map((voice: TTSVoice) => (
          <option key={voice.value} value={voice.value}>
            {voice.name}
          </option>
        ))}
      </select>
    </div>
  );
};

export default VoiceSelector;
