import React from 'react';
import { initials } from '../lib/telesalesEngine.ts';

const AVATAR_COLORS = ['#ffd6e0', '#d6f5e3', '#ffe9a8', '#d9d4ff', '#cdeefe'];

interface AgentAvatarProps {
  name: string;
  size: number;
  className?: string;
}

export const AgentAvatar: React.FC<AgentAvatarProps> = ({ name, size, className = '' }) => {
  const bg = AVATAR_COLORS[name.length % AVATAR_COLORS.length];
  return (
    <div
      className={`th-av relative rounded-full grid place-items-center fr font-bold text-[#1c1a3a] border-2 border-[var(--bd)] flex-none ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size / 2.8),
        backgroundColor: bg,
      }}
    >
      {initials(name)}
    </div>
  );
};
