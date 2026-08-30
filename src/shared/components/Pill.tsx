import { Status } from '@hackathon-os/product-ui';
import type { ReactNode } from 'react';

export type PillTone = 'positive' | 'warning' | 'negative' | 'info';

export function Pill({ children, tone = 'info' }: { readonly children: ReactNode; readonly tone?: PillTone }) {
  return <Status tone={tone}>{children}</Status>;
}
