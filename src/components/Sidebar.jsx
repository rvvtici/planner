export default function Sidebar({ open, files, current, onOpen, onRename, onDelete }) {
  const stop = fn => e => {
    e.stopPropagation();
    fn();
  };

  return (
    <aside
      className={`${open ? '' : 'hidden'} w-[260px] shrink-0 overflow-auto border-r border-zinc-300 bg-zinc-50 p-2 dark:border-zinc-700 dark:bg-zinc-900`}
    >
      {files.map(file => (
        <div
          key={file.name}
          title={file.name}
          onClick={() => onOpen(file.name)}
          className={`flex cursor-pointer items-center gap-1 rounded-md p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-800 ${
            file.name === current ? 'bg-zinc-200 dark:bg-zinc-800' : ''
          }`}
        >
          <span className="flex-1 truncate">{file.name}</span>
          <button className="cursor-pointer px-1.5" title="Renomear" onClick={stop(() => onRename(file.name))}>✎</button>
          <button className="cursor-pointer px-1.5" title="Excluir" onClick={stop(() => onDelete(file.name))}>🗑</button>
        </div>
      ))}
    </aside>
  );
}
