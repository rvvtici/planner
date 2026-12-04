import { useRef } from 'react';
import Btn from './Btn.jsx';
 
const TOOLS = [
  ['pen', 'Caneta'],
  ['hl', 'Marca-texto'],
  ['eraser', 'Borracha'],
  ['view', 'Navegar'],
];
const WIDTHS = [
  [1.5, 'Fina'],
  [2.5, 'Média'],
  [5, 'Grossa'],
];
 
export default function Toolbar({
  tool, onTool, color, onColor, strokeWidth, onStrokeWidth,
  fingerDraws, onFingerDraws, online,
  onToggleSidebar, onUpload, onUndo, onZoom, onLogout,
}) {
  const fileInput = useRef();
 
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-300 bg-zinc-50 px-2 py-1.5 dark:border-zinc-700 dark:bg-zinc-900">
      <Btn onClick={onToggleSidebar}>☰</Btn>
      <Btn onClick={() => fileInput.current.click()}>Abrir PDF</Btn>
      <input
        ref={fileInput}
        type="file"
        accept="application/pdf"
        multiple
        hidden
        onChange={e => {
          onUpload(e.target.files);
          e.target.value = '';
        }}
      />
 
      <span>|</span>
      {TOOLS.map(([id, label]) => (
        <Btn key={id} on={tool === id} onClick={() => onTool(id)}>{label}</Btn>
      ))}
      <input
        type="color"
        value={color}
        onChange={e => onColor(e.target.value)}
        className="h-[30px] w-[34px] cursor-pointer rounded-md border border-zinc-300 bg-transparent p-0 dark:border-zinc-700"
      />
      <select
        value={strokeWidth}
        onChange={e => onStrokeWidth(Number(e.target.value))}
        className="cursor-pointer rounded-md border border-zinc-300 bg-zinc-50 px-2.5 py-1 dark:border-zinc-700 dark:bg-zinc-900"
      >
        {WIDTHS.map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      <Btn onClick={onUndo}>Desfazer</Btn>
      <label className="flex items-center gap-1">
        <input type="checkbox" checked={fingerDraws} onChange={e => onFingerDraws(e.target.checked)} />
        dedo desenha
      </label>
 
      <span>|</span>
      <Btn onClick={() => onZoom(1 / 1.2)}>−</Btn>
      <Btn onClick={() => onZoom(1.2)}>+</Btn>
 
      <span className={`ml-auto text-xs ${online ? 'text-green-600' : 'text-red-600'}`}>
        {online ? '● ao vivo' : '○ offline'}
      </span>
      <Btn onClick={onLogout}>Sair</Btn>
    </div>
  );
}
 