import { useButton } from '@react-aria/button';
import type { AriaButtonProps } from '@react-aria/button';
import { useFocusRing } from '@react-aria/focus';
import { mergeProps } from '@react-aria/utils';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { useRef } from 'react';

export interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly tone?: 'primary' | 'quiet' | 'danger';
  readonly onPress?: () => void;
}

export function ActionButton({ tone = 'primary', children, onPress, disabled, type = 'button', ...nativeProps }: ActionButtonProps): ReactNode {
  const reference = useRef<HTMLButtonElement>(null);
  const ariaProps: AriaButtonProps<'button'> = {};
  if (onPress) ariaProps.onPress = onPress;
  if (disabled !== undefined) ariaProps.isDisabled = disabled;
  const { buttonProps } = useButton(ariaProps, reference);
  const { focusProps, isFocusVisible } = useFocusRing();
  return <button ref={reference} type={type} disabled={disabled} {...nativeProps} {...mergeProps(buttonProps, focusProps)} className={`action-button action-button--${tone}${isFocusVisible ? ' focus-visible' : ''}`}>{children}</button>;
}

export function Status({ tone, children }: { readonly tone: 'positive' | 'warning' | 'negative' | 'info'; readonly children: ReactNode }): ReactNode {
  return <span className={`status status--${tone}`}><span aria-hidden="true" />{children}</span>;
}

export function Metric({ label, value, detail }: { readonly label: string; readonly value: string; readonly detail?: string }): ReactNode {
  return <div className="metric"><span>{label}</span><strong>{value}</strong>{detail ? <small>{detail}</small> : null}</div>;
}

export function EmptyState({ title, children }: { readonly title: string; readonly children: ReactNode }): ReactNode {
  return <section className="empty-state" aria-live="polite"><h2>{title}</h2><p>{children}</p></section>;
}
