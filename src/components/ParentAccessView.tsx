import React, { useEffect, useState } from 'react';
import { KeyRound, RefreshCw, Users } from 'lucide-react';
import { getSupabaseClient } from '../lib/supabase';

type StudentOption = { id: string; full_name: string; student_code: string | null };
type ParentRow = { id: string; full_name: string; dni: string | null; phone: string | null; active: boolean };

function generateAccessCode(): string {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return String(10_000_000 + (values[0] % 90_000_000));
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

  async function refresh() {
    if (!db) throw new Error('No hay conexión con Supabase.');
    const [studentRes, parentRes] = await Promise.all([
      db.from('students').select('id,full_name,student_code').eq('active', true).order('full_name'),
      db.from('parents').select('id,full_name,dni,phone,active').eq('active', true).order('full_name'),
    ]);
    if (studentRes.error) throw studentRes.error;
    if (parentRes.error) throw parentRes.error;
    setStudents((studentRes.data || []) as StudentOption[]);
    setParents((parentRes.data || []) as ParentRow[]);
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
      setNotice('Acceso familiar creado. Entrega el código al apoderado.');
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
      setNotice('Código renovado. El código anterior ya no permite ingresar.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo renovar el código.');
    } finally { setSaving(false); }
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
          <p className="mt-2 text-center text-xs text-slate-600">Anótalo y entrégalo al apoderado. Por seguridad, no volverá a mostrarse completo.</p>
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
          {parents.map((parent) => (
            <div key={parent.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-semibold text-slate-900">{parent.full_name}</p>
                <p className="text-xs text-slate-500">{parent.dni || 'Sin DNI'} · {parent.phone || 'Sin celular'}</p>
              </div>
              <button type="button" disabled={saving} onClick={() => void regenerateCode(parent)} className="inline-flex min-h-10 items-center justify-center gap-2 self-start rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                <RefreshCw className="h-3.5 w-3.5" /> Renovar código
              </button>
            </div>
          ))}
          {parents.length === 0 && <p className="py-3 text-sm text-slate-500">Todavía no hay familias registradas.</p>}
        </div>
      </section>
    </div>
  );
};
