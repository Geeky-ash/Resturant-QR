'use client';

import { useRouter } from 'next/navigation';

export default function BackLink({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  return (
    <button className="back" onClick={() => router.back()}>
      {children}
    </button>
  );
}
