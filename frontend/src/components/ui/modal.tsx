'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  className?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
}

// How many modals are on screen right now. Anything that opens on its own (the
// review prompt) checks this so it never stacks on top of a form.
let openModals = 0;
export const isAnyModalOpen = () => openModals > 0;

const sizeClasses = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  xl: 'max-w-xl',
  full: 'max-w-4xl',
};

export function Modal({ isOpen, onClose, title, children, className, size = 'md' }: ModalProps) {
  const [closing, setClosing] = React.useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setClosing(false);
      document.body.style.overflow = 'hidden';
    }
    return () => { document.body.style.overflow = 'unset'; };
  }, [isOpen]);

  React.useEffect(() => {
    if (!isOpen) return;
    openModals += 1;
    return () => { openModals = Math.max(0, openModals - 1); };
  }, [isOpen]);

  const handleClose = () => {
    setClosing(true);
    setTimeout(() => {
      onClose();
      setClosing(false);
    }, 200);
  };

  if (!isOpen && !closing) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className={cn(
          'fixed inset-0 bg-black/50 backdrop-blur-sm',
          closing ? 'animate-fade-out' : 'animate-fade-in'
        )}
        onClick={handleClose}
      />
      <div
        className={cn(
          'relative w-full bg-background rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto',
          closing ? 'animate-scale-out' : 'animate-scale-in',
          sizeClasses[size],
          className
        )}
      >
        {title && (
          <div className="flex items-center justify-between p-6 border-b">
            <h2 className="text-xl font-semibold">{title}</h2>
            <button
              onClick={handleClose}
              className="p-2 rounded-lg hover:bg-muted transition-colors hover:rotate-90 duration-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        )}
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}
