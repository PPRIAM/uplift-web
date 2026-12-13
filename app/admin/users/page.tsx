'use client';

import { useState, useEffect, useCallback } from 'react';
import {
  Search,
  RefreshCw,
  UserCheck,
  UserMinus,
  Shield,
  PenSquare,
  Users as UsersIcon,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { listManagedUsers, updateUserRole, type ManagedUser } from '@/app/actions/user-role-actions';
import { useAdminLayoutStore } from '@/store/adminLayoutStore';
import type { UserRole } from '@/lib/auth/role-policy';

// Libellés et styles néo-brutalistes par rôle
const ROLE_BADGES: Record<UserRole, { label: string; className: string }> = {
  admin: { label: 'Admin', className: 'bg-[#0E1AD4] text-white' },
  author: { label: 'Auteur', className: 'bg-[#E0E7FF] text-[#0E1AD4]' },
  attendee: { label: 'Participant', className: 'bg-[#F1F5F9] text-[#334155]' },
};

// Helper partagé pour charger la liste des utilisateurs avec gestion d'erreur unifiée
async function requestManagedUsers(): Promise<{
  users?: ManagedUser[];
  error?: string;
}> {
  try {
    const res = await listManagedUsers();
    if (!res.success) {
      return { error: res.error || 'Erreur de chargement.' };
    }
    return { users: res.data || [] };
  } catch {
    return { error: 'Erreur technique lors du chargement des utilisateurs.' };
  }
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const { openValidationModal } = useAdminLayoutStore();

  // Charge les utilisateurs depuis la Server Action admin
  const fetchUsers = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      const result = await requestManagedUsers();
      if (result.error) {
        setFeedback({ type: 'error', message: result.error });
      } else {
        setUsers(result.users || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    requestManagedUsers().then((result) => {
      if (cancelled) return;
      if (result.error) {
        setFeedback({ type: 'error', message: result.error });
      } else {
        setUsers(result.users || []);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Demande confirmation avant promotion ou révocation du rôle auteur
  const handleToggleAuthorRole = (target: ManagedUser) => {
    const nextRole: 'attendee' | 'author' = target.role === 'author' ? 'attendee' : 'author';
    const isPromoting = nextRole === 'author';

    openValidationModal({
      title: isPromoting ? 'Nommer auteur' : 'Révoquer le rôle auteur',
      message: isPromoting
        ? `Voulez-vous accorder l'accès au Studio de rédaction à ${target.fullName} (${target.email}) ?`
        : `Voulez-vous retirer le rôle auteur à ${target.fullName} ? Ses articles existants seront conservés, mais l'accès à /studio sera bloqué.`,
      confirmText: isPromoting ? 'Nommer auteur' : 'Révoquer',
      cancelText: 'Annuler',
      onConfirm: async () => {
        setActionLoadingId(target.id);
        setFeedback(null);
        try {
          const res = await updateUserRole({ targetUserId: target.id, nextRole });
          if (!res.success) {
            setFeedback({ type: 'error', message: res.error || 'Impossible de modifier le rôle.' });
          } else {
            setUsers((prev) =>
              prev.map((u) => (u.id === target.id ? { ...u, role: nextRole } : u))
            );
            setFeedback({
              type: 'success',
              message: isPromoting
                ? `${target.fullName} est maintenant auteur.`
                : `Le rôle auteur de ${target.fullName} a été révoqué.`,
            });
          }
        } catch {
          setFeedback({ type: 'error', message: 'Erreur technique lors de la modification du rôle.' });
        } finally {
          setActionLoadingId(null);
        }
      },
    });
  };

  // Filtrage côté client réactif
  const filteredUsers = users.filter((u) => {
    const matchesRole = roleFilter === 'all' || u.role === roleFilter;
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q || u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    return matchesRole && matchesQuery;
  });

  const totalCount = users.length;
  const authorCount = users.filter((u) => u.role === 'author').length;
  const adminCount = users.filter((u) => u.role === 'admin').length;

  return (
    <div className="flex flex-col gap-6">
      {/* En-tête de section */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="font-display font-extrabold text-2xl text-black tracking-tight">
            Utilisateurs & Rôles éditoriaux
          </h2>
          <p className="text-sm text-slate-600 font-medium mt-1">
            Attribuez ou révoquez le rôle d&apos;auteur pour ouvrir l&apos;accès au Studio de rédaction.
          </p>
        </div>

        <button
          onClick={fetchUsers}
          disabled={loading}
          className="px-4 py-2.5 border-2 border-black bg-white hover:bg-slate-50 text-black rounded-lg font-bold text-xs flex items-center gap-2 shadow-[3px_3px_0px_0px_#000000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none transition-all cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} /> Actualiser
        </button>
      </div>

      {/* Cartes KPI */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border-4 border-black rounded-[16px] p-5 shadow-[4px_4px_0px_0px_#000000] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 font-mono">
              Comptes inscrits
            </p>
            <p className="font-display font-extrabold text-3xl text-black mt-1">{totalCount}</p>
          </div>
          <div className="w-11 h-11 rounded-xl border-2 border-black bg-[#F1F5F9] flex items-center justify-center">
            <UsersIcon size={20} className="text-black" />
          </div>
        </div>

        <div className="bg-white border-4 border-black rounded-[16px] p-5 shadow-[4px_4px_0px_0px_#000000] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 font-mono">
              Auteurs actifs
            </p>
            <p className="font-display font-extrabold text-3xl text-[#0E1AD4] mt-1">{authorCount}</p>
          </div>
          <div className="w-11 h-11 rounded-xl border-2 border-black bg-[#E0E7FF] flex items-center justify-center">
            <PenSquare size={20} className="text-[#0E1AD4]" />
          </div>
        </div>

        <div className="bg-white border-4 border-black rounded-[16px] p-5 shadow-[4px_4px_0px_0px_#000000] flex items-center justify-between">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 font-mono">
              Administrateurs
            </p>
            <p className="font-display font-extrabold text-3xl text-black mt-1">{adminCount}</p>
          </div>
          <div className="w-11 h-11 rounded-xl border-2 border-black bg-[#0E1AD4] flex items-center justify-center">
            <Shield size={20} className="text-white" />
          </div>
        </div>
      </div>

      {/* Message de retour */}
      {feedback && (
        <div
          className={`flex items-center gap-2 p-4 border-2 border-black rounded-xl font-bold text-sm shadow-[3px_3px_0px_0px_#000000] ${
            feedback.type === 'success'
              ? 'bg-emerald-100 text-emerald-900'
              : 'bg-red-100 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Barre de recherche et filtres par rôle */}
      <div className="bg-white border-4 border-black rounded-[18px] p-5 shadow-[6px_6px_0px_0px_#000000] flex flex-col gap-4">
        <div className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-4">
          <div className="relative flex-1 max-w-md">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-black" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par nom ou e-mail..."
              className="w-full pl-10 pr-4 py-2.5 border-2 border-black rounded-lg bg-[#F8FAFC] text-sm font-semibold text-black placeholder-slate-500 focus:outline-none focus:bg-white"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { value: 'all', label: 'Tous' },
                { value: 'author', label: 'Auteurs' },
                { value: 'attendee', label: 'Participants' },
                { value: 'admin', label: 'Admins' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.value}
                onClick={() => setRoleFilter(tab.value)}
                className={`px-3 py-1.5 border-2 border-black rounded-lg font-bold text-xs cursor-pointer transition-all ${
                  roleFilter === tab.value
                    ? 'bg-[#0E1AD4] text-white shadow-[1px_1px_0px_0px_#000000] translate-x-[1px] translate-y-[1px]'
                    : 'bg-white text-black shadow-[3px_3px_0px_0px_#000000] hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Tableau des utilisateurs */}
        <div className="overflow-x-auto border-2 border-black rounded-xl">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#0F172A] text-white text-[11px] font-mono uppercase tracking-wider">
                <th className="py-3.5 px-4">Utilisateur</th>
                <th className="py-3.5 px-4">Rôle</th>
                <th className="py-3.5 px-4">Articles</th>
                <th className="py-3.5 px-4">Inscrit le</th>
                <th className="py-3.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y-2 divide-slate-200 text-sm">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center font-semibold text-slate-500">
                    Chargement des utilisateurs...
                  </td>
                </tr>
              ) : filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center font-semibold text-slate-500">
                    Aucun utilisateur trouvé.
                  </td>
                </tr>
              ) : (
                filteredUsers.map((u) => {
                  const badge = ROLE_BADGES[u.role] ?? ROLE_BADGES.attendee;
                  const isBusy = actionLoadingId === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg border-2 border-black bg-[#E0E7FF] text-[#0E1AD4] font-mono font-bold flex items-center justify-center flex-shrink-0">
                            {(u.fullName || u.email || 'U')[0]?.toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-black truncate">{u.fullName}</p>
                            <p className="text-xs text-slate-500 font-mono truncate">{u.email}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2.5 py-1 border-2 border-black rounded-full text-[11px] font-extrabold uppercase tracking-wide font-mono ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-black">
                        {u.articlesCount}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                        {new Date(u.createdAt).toLocaleDateString('fr-FR')}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {u.role === 'admin' ? (
                          <span className="text-xs font-mono font-bold text-slate-400">
                            Protégé
                          </span>
                        ) : (
                          <button
                            onClick={() => handleToggleAuthorRole(u)}
                            disabled={isBusy}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 border-2 border-black rounded-lg font-bold text-xs cursor-pointer transition-all shadow-[2px_2px_0px_0px_#000000] active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50 ${
                              u.role === 'author'
                                ? 'bg-red-50 text-red-700 hover:bg-red-100'
                                : 'bg-[#E0E7FF] text-[#0E1AD4] hover:bg-[#c7d2fe]'
                            }`}
                          >
                            {u.role === 'author' ? (
                              <>
                                <UserMinus size={14} /> Révoquer auteur
                              </>
                            ) : (
                              <>
                                <UserCheck size={14} /> Nommer auteur
                              </>
                            )}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
