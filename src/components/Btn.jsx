const base = 'cursor-pointer rounded-md border px-2.5 py-1';
const idle =
  'border-zinc-300 bg-zinc-50 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800';
const active = 'border-blue-600 bg-blue-600 text-white dark:border-blue-400 dark:bg-blue-400 dark:text-zinc-900';

export default function Btn({ on, className = '', ...props }) {
  return <button {...props} className={`${base} ${on ? active : idle} ${className}`} />;
}
