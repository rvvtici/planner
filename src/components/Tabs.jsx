export default function Tabs({ tabs, current, onSelect, onClose }) {
  return (
    <div className="flex gap-0.5 overflow-x-auto border-b border-zinc-300 bg-zinc-50 px-2 pt-1 dark:border-zinc-700 dark:bg-zinc-900">
      {tabs.map(tab => (
        <div
          key={tab.name}
          onClick={() => onSelect(tab.name)}
          className={`flex max-w-[220px] cursor-pointer items-center gap-2 whitespace-nowrap rounded-t-md border border-b-0 border-zinc-300 px-2.5 py-1.5 dark:border-zinc-700 ${
            tab.name === current ? 'bg-zinc-200 font-semibold dark:bg-zinc-800' : ''
          }`}
        >
          <span className="truncate">{tab.name}</span>
          <b
            onClick={e => {
              e.stopPropagation();
              onClose(tab.name);
            }}
          >
            ×
          </b>
        </div>
      ))}
    </div>
  );
}
