import type { ComponentType, ReactNode } from 'react';
import type { IconProps } from './Icons';

interface EmptyStateProps {
  icon: ComponentType<IconProps>;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <div className="empty-state">
      <span className="empty-icon" aria-hidden="true">
        <Icon size={24} />
      </span>
      <h3>{title}</h3>
      <div className="empty-copy">{children}</div>
      {action ? <div className="empty-actions">{action}</div> : null}
    </div>
  );
}
