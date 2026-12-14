'use client';

import { useEffect, useRef, useState } from 'react';
import { Save, Upload, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  getMyAuthorProfile,
  updateMyAuthorProfile,
  type AuthorProfileFormData,
} from '@/app/actions/studio-profile-actions';

/**
 * Page de gestion du profil public de l'auteur connecté (/studio/profile).
 */
export default function StudioProfilePage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [profile, setProfile] = useState<AuthorProfileFormData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Chargement initial protégé contre le démontage
  useEffect(() => {
    let active = true;
    getMyAuthorProfile()
      .then((res) => {
        if (!active) return;
        if (res.success && res.data) {
          setProfile(res.data);
        } else {
          setFeedback({ type: 'error', message: res.error || 'Profil introuvable.' });
        }
      })
      .catch(() => {
        if (!active) return;
        setFeedback({ type: 'error', message: 'Erreur technique lors du chargement du profil.' });
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAvatarUpload = async (file: File) => {
    setUploading(true);
    setFeedback(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('scope', 'avatar');
      const res = await fetch('/api/studio/upload', { method: 'POST', body: formData });
      const payload = await res.json();
      if (!res.ok || !payload.success || !payload.data?.url) {
        setFeedback({ type: 'error', message: payload.error || 'Échec du téléversement.' });
        return;
      }
      setProfile((prev) => (prev ? { ...prev, avatarUrl: payload.data.url } : prev));
    } catch {
      setFeedback({ type: 'error', message: 'Erreur réseau lors du téléversement.' });
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await updateMyAuthorProfile({
        fullName: profile.fullName,
        slug: profile.slug,
        bio: profile.bio,
        avatarUrl: profile.avatarUrl || '',
        socialLinks: profile.socialLinks,
      });
      if (!res.success || !res.data) {
        setFeedback({ type: 'error', message: res.error || 'Erreur lors de la sauvegarde.' });
      } else {
        setProfile(res.data);
        setFeedback({ type: 'success', message: 'Profil auteur mis à jour avec succès.' });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Erreur technique lors de la sauvegarde.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-white border-4 border-black rounded-2xl p-10 text-center font-semibold text-slate-500">
        Chargement de votre profil...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="bg-red-100 border-4 border-black rounded-2xl p-6 font-bold text-red-900">
        {feedback?.message || 'Profil indisponible.'}
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <h1 className="font-display font-extrabold text-3xl text-black mb-2">Mon Profil Auteur</h1>
      <p className="text-sm text-slate-600 font-medium mb-6">
        Ces informations apparaissent sur vos articles et votre page publique /authors/{profile.slug}.
      </p>

      {feedback && (
        <div
          className={`flex items-center gap-2 p-4 border-2 border-black rounded-xl font-bold text-sm mb-6 shadow-[3px_3px_0px_0px_#000000] ${
            feedback.type === 'success'
              ? 'bg-emerald-100 text-emerald-900'
              : 'bg-red-100 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}
          <span>{feedback.message}</span>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="bg-white border-4 border-black rounded-2xl p-6 shadow-[6px_6px_0px_0px_#000000] flex flex-col gap-5"
      >
        <div className="flex items-center gap-4">
          <div className="w-20 h-20 rounded-2xl border-2 border-black bg-[#E0E7FF] overflow-hidden flex items-center justify-center font-display font-extrabold text-2xl text-[#0E1AD4]">
            {profile.avatarUrl ? (
              <img src={profile.avatarUrl} alt={profile.fullName} className="w-full h-full object-cover" />
            ) : (
              profile.fullName[0]?.toUpperCase() || 'A'
            )}
          </div>
          <div>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 border-2 border-black rounded-lg bg-[#F8FAFC] hover:bg-slate-100 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
              Changer la photo
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleAvatarUpload(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono mb-1.5">
              Nom complet
            </label>
            <input
              type="text"
              required
              value={profile.fullName}
              onChange={(e) => setProfile({ ...profile, fullName: e.target.value })}
              className="w-full px-3.5 py-2.5 border-2 border-black rounded-lg text-sm font-semibold bg-[#F8FAFC]"
            />
          </div>
          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono mb-1.5">
              Slug public
            </label>
            <input
              type="text"
              required
              value={profile.slug}
              onChange={(e) => setProfile({ ...profile, slug: e.target.value })}
              className="w-full px-3.5 py-2.5 border-2 border-black rounded-lg text-sm font-mono bg-[#F8FAFC]"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-slate-600 font-mono mb-1.5">
            Biographie
          </label>
          <textarea
            rows={4}
            value={profile.bio}
            onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
            placeholder="Présentez votre parcours et vos sujets..."
            className="w-full px-3.5 py-2.5 border-2 border-black rounded-lg text-sm bg-[#F8FAFC] resize-none"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <input
            type="url"
            value={profile.socialLinks.twitter || ''}
            onChange={(e) =>
              setProfile({
                ...profile,
                socialLinks: { ...profile.socialLinks, twitter: e.target.value },
              })
            }
            placeholder="URL X / Twitter"
            className="px-3.5 py-2 border-2 border-black rounded-lg text-xs bg-[#F8FAFC]"
          />
          <input
            type="url"
            value={profile.socialLinks.instagram || ''}
            onChange={(e) =>
              setProfile({
                ...profile,
                socialLinks: { ...profile.socialLinks, instagram: e.target.value },
              })
            }
            placeholder="URL Instagram"
            className="px-3.5 py-2 border-2 border-black rounded-lg text-xs bg-[#F8FAFC]"
          />
          <input
            type="url"
            value={profile.socialLinks.linkedin || ''}
            onChange={(e) =>
              setProfile({
                ...profile,
                socialLinks: { ...profile.socialLinks, linkedin: e.target.value },
              })
            }
            placeholder="URL LinkedIn"
            className="px-3.5 py-2 border-2 border-black rounded-lg text-xs bg-[#F8FAFC]"
          />
          <input
            type="url"
            value={profile.socialLinks.website || ''}
            onChange={(e) =>
              setProfile({
                ...profile,
                socialLinks: { ...profile.socialLinks, website: e.target.value },
              })
            }
            placeholder="Site web personnel"
            className="px-3.5 py-2 border-2 border-black rounded-lg text-xs bg-[#F8FAFC]"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 border-2 border-black rounded-lg bg-[#0E1AD4] text-white font-bold text-sm flex items-center gap-2 shadow-[3px_3px_0px_0px_#000000] cursor-pointer disabled:opacity-50"
          >
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
            Enregistrer mon profil
          </button>
        </div>
      </form>
    </div>
  );
}
