import { useState, type FormEvent } from 'react';

/** The "new file path" box above a workspace's file tree. */
export function useNewFileForm(create: (path: string) => Promise<void>) {
  const [path, setPath] = useState('');
  return {
    path,
    setPath,
    canCreate: path.trim().length > 0,
    submit: (event: FormEvent) => {
      event.preventDefault();
      const value = path.trim();
      if (!value) return;
      setPath('');
      void create(value);
    },
  };
}
