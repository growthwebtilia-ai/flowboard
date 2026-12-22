import { createClient } from '@supabase/supabase-js';

// La clave "publishable" es pública por diseño: la seguridad real la dan las políticas RLS de la base.
export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error('Faltan VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY. Copia .env.example a .env.local y complétalo.');

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

// Se captura al cargar: supabase-js limpia el hash de la URL al procesar el enlace del correo.
export const ARRIVED_BY_LINK = /[#&]type=(invite|recovery)/.test(typeof window !== 'undefined' ? window.location.hash : '');
