import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Workspace } from '../lib/types.js';
import { useWorkspaces } from './useWorkspaces.js';

/** Workspace list page: create (then open) and delete-with-confirmation. */
export function useWorkspacesPage() {
  const navigate = useNavigate();
  const workspaces = useWorkspaces();
  const [name, setName] = useState('');
  const [deleting, setDeleting] = useState<Workspace | null>(null);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    const value = name.trim();
    if (!value) return;
    setName('');
    const created = await workspaces.create(value);
    if (created) navigate(`/workspaces/${created.id}`);
  };

  const confirmDelete = () => {
    const target = deleting;
    setDeleting(null);
    if (target) void workspaces.remove(target.id);
  };

  return { ...workspaces, name, setName, create, deleting, requestDelete: setDeleting, cancelDelete: () => setDeleting(null), confirmDelete };
}
