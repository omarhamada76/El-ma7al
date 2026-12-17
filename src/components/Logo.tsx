import React from 'react';

export function LogoTextWhite({ className }: { className?: string }) {
  return (
    <img
      src="/vet-pharmacy-icon.png"
      alt="الصيدلية البيطرية"
      className={className}
      style={{ objectFit: 'contain' }}
      aria-label="الصيدلية البيطرية"
    />
  );
}

export function LogoFull({ className }: { className?: string }) {
  return (
    <img
      src="/vet-pharmacy-logo.png"
      alt="الصيدلية البيطرية"
      className={className}
      style={{ objectFit: 'contain' }}
    />
  );
}
