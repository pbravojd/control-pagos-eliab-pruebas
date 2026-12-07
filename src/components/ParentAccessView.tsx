import React, { useEffect, useState } from 'react';
import { KeyRound, Eye, EyeOff, Pencil, Users } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

type StudentOption = { id: string; full_name: string; student_code: string | null };
type ParentRow = { id: string; full_name: string; dni: string | null; phone: string | null; email: string | null; address: string | null; active: boolean };

function generateAccessCode(): string {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return String(100_000 + (values[0] % 900_000));
}

export const ParentAccessView: React.FC = () => {
  const db = getSupabaseClient();
  const [students, setStudents] = useState<StudentOption[]>([]);
  const [parents, setParents] = useState<ParentRow[]>([]);
  const [fullName, setFullName] = useState('');
  const [dni, setDni] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
  const [issuedCode, setIssuedCode] = useState('');
  const [issuedFor, setIssuedFor] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [parentCodes, setParentCodes] = useState<Record<string, { suffix: string; full: string; loading: boolean }>>({});
  const [editingParentId, setEditingParentId] = useState('');
  const [parentDraft, setParentDraft] = useState({ full_name: '', dni: '', phone: '', email: '', address: '' });

  async function refresh() {
    if (!db) throw new Error('No hay conexión con Supabase.');
    const [studentRes, parentRes] = await Promise.all([
      db.from('students').select('id,full_name,student_code').eq('active', true).order('full_name'),
      db.from('parents').select('id,full_name,dni,phone,email,address,active').eq('active', true).order('full_name'),
    ]);
    if (studentRes.error) throw studentRes.error;
    if (parentRes.error) throw parentRes.error;
    setStudents((studentRes.data || []) as StudentOption[]);
    setParents((parentRes.data || []) as ParentRow[]);
    const { data: codeRows, error: codeError } = await db.from('access_codes').select('entity_id,code_suffix').eq('entity_type','padre_de_familia').eq('active',true);
    if (codeError) throw codeError;
    setParentCodes(Object.fromEntries((codeRows || []).map((row: any) => [row.entity_id, { suffix: row.code_suffix || '••', full: '', loading: false }])));
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      try { await refresh(); }
      catch (e) { if (alive) setError(e instanceof Error ? e.message : 'No se pudo cargar la información.'); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, []);

  function toggleStudent(id: string) {
    setSelectedStudents((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  async function createParent(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !fullName.trim() || selectedStudents.length === 0) return;
    setSaving(true); setError(''); setNotice(''); setIssuedCode('');
    const newCode = generateAccessCode();
    try {
      const { data, error: rpcError } = await db.rpc('fn_admin_create_parent_with_code', {
        p_full_name: fullName.trim(),
        p_dni: dni.trim() || null,
        p_phone: phone.trim() || null,
        p_email: email.trim() || null,
        p_address: address.trim() || null,
        p_student_ids: selectedStudents,
        p_code: newCode,
      });
      if (rpcError) throw rpcError;
      setIssuedCode(newCode);
      setIssuedFor(fullName.trim());
      setFullName(''); setDni(''); setPhone(''); setEmail(''); setAddress(''); setSelectedStudents([]);
      await refresh();
      setNotice('Acceso familiar creado. Entrega el código al apoderado. Puedes volver a visualizarlo desde Familias registradas.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo registrar el acceso familiar. Si el código colisionó, vuelve a intentarlo.');
    } finally { setSaving(false); }
  }

  async function regenerateCode(parent: ParentRow) {
    if (!db) return;
    setSaving(true); setError(''); setNotice(''); setIssuedCode('');
    const newCode = generateAccessCode();
    try {
      const { error: rpcError } = await db.rpc('fn_admin_set_access_code', {
        p_entity_type: 'padre_de_familia',
        p_entity_id: parent.id,
        p_code: newCode,
      });
      if (rpcError) throw rpcError;
      setIssuedCode(newCode);
      setIssuedFor(parent.full_name);
      setNotice('Código actualizado. El código anterior ya no permite ingresar.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo renovar el código.');
    } finally { setSaving(false); }
  }

  async function toggleParentCode(parentId: string) {
    const current = parentCodes[parentId];
    if (current?.full) { setParentCodes((prev) => ({ ...prev, [parentId]: { ...prev[parentId], full: '' } })); return; }
    if (!db) return;
    setParentCodes((prev) => ({ ...prev, [parentId]: { suffix: current?.suffix || '••', full: '', loading: true } }));
    try {
      const { data, error: rpcError } = await db.rpc('fn_admin_get_parent_access_code', { p_parent_id: parentId });
      if (rpcError) throw rpcError;
      setParentCodes((prev) => ({ ...prev, [parentId]: { suffix: prev[parentId]?.suffix || '••', full: data || '', loading: false } }));
    } catch (e) {
      setParentCodes((prev) => ({ ...prev, [parentId]: { suffix: prev[parentId]?.suffix || '••', full: '', loading: false } }));
      setError(e instanceof Error ? e.message : 'No se pudo consultar el código familiar.');
    }
  }

  function startEditParent(parent: ParentRow) {
    setEditingParentId(parent.id);
    setParentDraft({ full_name: parent.full_name || '', dni: parent.dni || '', phone: parent.phone || '', email: parent.email || '', address: parent.address || '' });
    setError(''); setNotice('');
  }

  async function saveParentProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!db || !editingParentId || !parentDraft.full_name.trim()) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const { error: rpcError } = await db.rpc('fn_admin_update_parent_profile', { p_parent_id: editingParentId, p_full_name: parentDraft.full_name.trim(), p_dni: parentDraft.dni.trim() || null, p_phone: parentDraft.phone.trim() || null, p_email: parentDraft.email.trim() || null, p_address: parentDraft.address.trim() || null });
      if (rpcError) throw rpcError;
      setEditingParentId(''); await refresh(); setNotice('Datos del apoderado actualizados.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudieron actualizar los datos del apoderado.'); }
    finally { setSaving(false); }
  }

  if (loading) return <div className="rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-600">Cargando accesos familiares...</div>;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold text-slate-900">Acceso de familias</h1>
        <p className="mt-1 text-sm text-slate-600">Registra a cada apoderado, vincula a sus hijos y genera un único código familiar.</p>
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}

      {issuedCode && (
        <section className="rounded-2xl border border-[#9CC9E8] bg-[#F0F7FC] p-5">
          <div className="flex items-center gap-2 text-sm font-bold text-[#003B82]"><KeyRound className="h-4 w-4" /> Código familiar de {issuedFor}</div>
          <p className="mt-3 text-center font-mono text-3xl font-bold tracking-[0.35em] text-[#003B82]">{issuedCode}</p>
          <p className="mt-2 text-center text-xs text-slate-600">Entrégalo al apoderado. Puedes volver a mostrarlo u ocultarlo desde Familias registradas.</p>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex items-center gap-2">
          <Users className="h-5 w-5 text-[#007A94]" />
          <h2 className="font-bold text-slate-900">Registrar apoderado</h2>
        </div>
        <form onSubmit={createParent} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">Nombres y apellidos *
              <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Nombre completo del apoderado" />
            </label>
            <label className="text-sm font-medium text-slate-700">DNI
              <input value={dni} onChange={(e) => setDni(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" maxLength={8} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Opcional" />
            </label>
            <label className="text-sm font-medium text-slate-700">Celular
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Opcional" />
            </label>
            <label className="text-sm font-medium text-slate-700">Correo electrónico
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Opcional" />
            </label>
            <label className="text-sm font-medium text-slate-700">Dirección
              <input value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1.5 min-h-11 w-full rounded-xl border border-slate-300 px-3" placeholder="Opcional" />
            </label>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold text-slate-800">Hijos vinculados al código familiar *</p>
            <div className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-3">
              {students.map((student) => (
                <label key={student.id} className="flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-sm text-slate-700 hover:bg-slate-50">
                  <input type="checkbox" checked={selectedStudents.includes(student.id)} onChange={() => toggleStudent(student.id)} className="h-4 w-4 rounded border-slate-300 text-[#003B82] focus:ring-[#0093B2]" />
                  <span>{student.full_name}{student.student_code ? <span className="ml-2 text-xs text-slate-400">({student.student_code})</span> : null}</span>
                </label>
              ))}
              {students.length === 0 && <p className="py-3 text-sm text-slate-500">No hay alumnos activos registrados.</p>}
            </div>
            <p className="mt-1 text-xs text-slate-500">Puedes seleccionar a todos los hijos del mismo apoderado.</p>
          </div>

          <button type="submit" disabled={saving || !fullName.trim() || selectedStudents.length === 0} className="min-h-11 rounded-xl bg-[#003B82] px-5 text-sm font-semibold text-white disabled:opacity-50">
            {saving ? 'Generando acceso...' : 'Registrar y generar código'}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 font-bold text-slate-900">Familias registradas</h2>
        <div className="divide-y divide-slate-100">
          {parents.map((parent) => {
            const code = parentCodes[parent.id];
            return <div key={parent.id} className="border-b border-slate-100 py-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="text-sm font-semibold text-slate-900">{parent.full_name}</p><p className="text-xs text-slate-500">{parent.dni || 'Sin DNI'} · {parent.phone || 'Sin celular'} · {parent.email || 'Sin correo'}</p><p className="mt-1 text-xs text-slate-500">{parent.address || 'Sin dirección'}</p></div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-sm font-semibold tracking-wider text-slate-700">Código: {code?.full || ('••••' + (code?.suffix || '••'))}</span>
                  <button type="button" disabled={saving || code?.loading} onClick={() => void toggleParentCode(parent.id)} aria-label={code?.full ? 'Ocultar código familiar' : 'Mostrar código familiar'} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50">{code?.loading ? 'Consultando…' : code?.full ? <><EyeOff className="h-4 w-4" /> Ocultar</> : <><Eye className="h-4 w-4" /> Ver código</>}</button>
                  <button type="button" disabled={saving} onClick={() => startEditParent(parent)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"><Pencil className="h-4 w-4" /> Editar datos</button>
                </div>
              </div>
              {editingParentId === parent.id && <form onSubmit={saveParentProfile} className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700 sm:col-span-2">Nombres y apellidos *<input required value={parentDraft.full_name} onChange={(e) => setParentDraft((d) => ({ ...d, full_name: e.target.value }))} className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" /></label>
                <label className="text-xs font-semibold text-slate-700">DNI<input value={parentDraft.dni} onChange={(e) => setParentDraft((d) => ({ ...d, dni: e.target.value.replace(/\D/g, '').slice(0, 8) }))} maxLength={8} inputMode="numeric" className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" /></label>
                <label className="text-xs font-semibold text-slate-700">Celular<input value={parentDraft.phone} onChange={(e) => setParentDraft((d) => ({ ...d, phone: e.target.value }))} className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" /></label>
                <label className="text-xs font-semibold text-slate-700">Correo electrónico<input type="email" value={parentDraft.email} onChange={(e) => setParentDraft((d) => ({ ...d, email: e.target.value }))} className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" /></label>
                <label className="text-xs font-semibold text-slate-700">Dirección<input value={parentDraft.address} onChange={(e) => setParentDraft((d) => ({ ...d, address: e.target.value }))} className="mt-1.5 min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" /></label>
                <div className="flex flex-wrap gap-2 sm:col-span-2"><button type="submit" disabled={saving || !parentDraft.full_name.trim()} className="min-h-10 rounded-lg bg-[#003B82] px-4 text-xs font-semibold text-white disabled:opacity-50">{saving ? 'Guardando…' : 'Guardar cambios'}</button><button type="button" onClick={() => setEditingParentId('')} className="min-h-10 rounded-lg border border-slate-300 px-4 text-xs font-semibold text-slate-700">Cancelar</button></div>
              </form>}
            </div>;
          })}
          {parents.length === 0 && <p className="py-3 text-sm text-slate-500">Todavía no hay familias registradas.</p>}
        </div>
      </section>
    </div>
  );
};
