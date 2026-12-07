import React, { useEffect, useState } from 'react';
import { Camera, LoaderCircle, Save, UserRound } from 'lucide-react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';

type TeacherProfile = {
  id: string;
  full_name: string;
  dni: string | null;
  phone: string | null;
  specialty: string | null;
  avatar_url: string | null;
  email: string | null;
};

export const TeacherProfileView: React.FC = () => {
  const [profile, setProfile] = useState<TeacherProfile | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      const supabase = getSupabaseClient();
      if (!isSupabaseConfigured() || !supabase) {
        setError('El perfil requiere conexión con Supabase.');
        setLoading(false);
        return;
      }
      const { data, error: loadError } = await supabase.rpc('fn_teacher_get_own_profile');
      if (!active) return;
      const row = Array.isArray(data) ? data[0] : data;
      if (loadError || !row) {
        setError(loadError?.message || 'No se encontró tu perfil docente. Comunícate con administración.');
      } else {
        const item = row as TeacherProfile;
        setProfile(item);
        setFullName(item.full_name || '');
        setPhone(item.phone || '');
        setSpecialty(item.specialty || '');
        setAvatarUrl(item.avatar_url || '');
      }
      setLoading(false);
    };
    void load();
    return () => { active = false; };
  }, []);

  const handlePhoto = async (file?: File) => {
    if (!file || !profile) return;
    setError('');
    setMessage('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Usa una imagen JPG, PNG o WEBP.');
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      setError('La foto no debe superar los 3 MB.');
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setBusy(true);
    const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const path = `${profile.id}/${Date.now()}.${extension}`;
    const { error: uploadError } = await supabase.storage.from('teacher-avatars').upload(path, file, {
      contentType: file.type,
      cacheControl: '3600',
      upsert: false,
    });
    if (uploadError) {
      setError(`No se pudo subir la foto: ${uploadError.message}`);
    } else {
      const { data } = supabase.storage.from('teacher-avatars').getPublicUrl(path);
      setAvatarUrl(data.publicUrl);
      setMessage('Foto cargada. Pulsa Guardar cambios para publicarla en tu perfil.');
    }
    setBusy(false);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !profile) return;
    setBusy(true);
    setError('');
    setMessage('');
    const { error: saveError } = await supabase.rpc('fn_teacher_update_own_profile', {
      p_full_name: fullName,
      p_phone: phone,
      p_specialty: specialty,
      p_avatar_url: avatarUrl || null,
    });
    if (saveError) setError(`No se pudieron guardar los cambios: ${saveError.message}`);
    else {
      setProfile({ ...profile, full_name: fullName, phone, specialty, avatar_url: avatarUrl || null });
      setMessage('Tu perfil se actualizó correctamente.');
    }
    setBusy(false);
  };

  if (loading) return <div className="flex items-center gap-2 p-6 text-sm text-slate-500"><LoaderCircle className="h-4 w-4 animate-spin" /> Cargando perfil...</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header><p className="text-xs font-bold uppercase tracking-wider text-teal-700">Mi cuenta</p><h1 className="mt-1 text-2xl font-bold text-slate-900">Mi perfil docente</h1><p className="mt-1 text-sm text-slate-500">Mantén actualizados tus datos para que las familias puedan identificarte y comunicarse contigo.</p></header>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{message}</div>}
      <form onSubmit={save} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:items-center">
          <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-2 border-teal-100 bg-teal-50">
            {avatarUrl ? <img src={avatarUrl} alt="Foto de perfil" className="h-full w-full object-cover" /> : <UserRound className="h-10 w-10 text-teal-700" />}
          </div>
          <div className="text-center sm:text-left"><label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-100"><Camera className="h-4 w-4" /> Cambiar foto<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void handlePhoto(e.target.files?.[0]); e.currentTarget.value = ''; }} /></label><p className="mt-1 text-xs text-slate-500">JPG, PNG o WEBP · máximo 3 MB</p></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 text-sm font-semibold text-slate-700 sm:col-span-2">Nombres y apellidos<input required minLength={3} value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal" /></label>
          <label className="space-y-1 text-sm font-semibold text-slate-700">Celular<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" maxLength={20} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal" placeholder="Número que verán las familias" /></label>
          <label className="space-y-1 text-sm font-semibold text-slate-700">Especialidad<input value={specialty} onChange={(e) => setSpecialty(e.target.value)} maxLength={120} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 font-normal" placeholder="Ej. Educación primaria" /></label>
          <label className="space-y-1 text-sm font-semibold text-slate-700">DNI<input value={profile?.dni || ''} readOnly className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-normal text-slate-500" /></label>
          <label className="space-y-1 text-sm font-semibold text-slate-700">Correo<input value={profile?.email || ''} readOnly className="mt-1 min-h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-normal text-slate-500" /></label>
        </div>
        <p className="text-xs text-slate-500">Tu nombre, foto, especialidad y celular podrán ser vistos por los padres de tus alumnos. El DNI y correo no se muestran en el directorio familiar.</p>
        <button type="submit" disabled={busy || !profile} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#0F766E] px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60"><Save className="h-4 w-4" /> {busy ? 'Guardando...' : 'Guardar cambios'}</button>
      </form>
    </div>
  );
};
