
import React, { useRef, useState } from 'react';
import { Todo, Priority, Subtask, NoteDoc, NoteFolder, AttachmentMeta } from '../types';
import { CheckIcon, TrashIcon, SpeakerIcon, FlagIcon, ChevronUpIcon, ChevronDownIcon, PlusIcon, XMarkIcon, ClockIcon, DocumentIcon } from './Icons';
import { speakText } from '../services/geminiService';

interface TodoItemProps {
  todo: Todo;
  onUpdate: (todo: Todo) => void;
  onDelete: (id: string) => void;
  notes?: NoteDoc[];
  noteFolders?: NoteFolder[];
  onOpenNote?: (noteId: string) => void;
  onOpenAttachment?: (attachment: AttachmentMeta) => void;
  onDeleteAttachment?: (todoId: string, attachmentId: string) => void;
  onAttachFiles?: (todoId: string, files: File[]) => Promise<void>;
  onOpenMobileDetail?: (todoId: string) => void;
  onCloseMobileDetail?: () => void;
  isMobileDetail?: boolean;
  isDropTarget?: boolean;
}

export const TodoItem: React.FC<TodoItemProps> = ({
  todo,
  onUpdate,
  onDelete,
  notes = [],
  noteFolders = [],
  onOpenNote,
  onOpenAttachment,
  onDeleteAttachment,
  onAttachFiles,
  onOpenMobileDetail,
  onCloseMobileDetail,
  isMobileDetail = false,
  isDropTarget = false,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [newSubtask, setNewSubtask] = useState('');
  const [isLinkPickerOpen, setIsLinkPickerOpen] = useState(false);
  const [linkQuery, setLinkQuery] = useState('');
  const [isAttaching, setIsAttaching] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const linkedNoteIds = todo.linkedNotes || [];
  const attachments = todo.attachments || [];
  const subtasks = todo.subtasks || [];
  const linkedNotes = linkedNoteIds
    .map((id) => notes.find((n) => n.id === id) || null)
    .filter((n): n is NoteDoc => !!n);

  const getFolderName = (folderId: string | null | undefined) => {
    if (!folderId) return 'Sin carpeta';
    const folder = noteFolders.find((f) => f.id === folderId);
    return folder?.name || 'Sin carpeta';
  };

  const linkNote = (noteId: string) => {
    const current = new Set(todo.linkedNotes || []);
    current.add(noteId);
    onUpdate({ ...todo, linkedNotes: Array.from(current) });
  };

  const unlinkNote = (noteId: string) => {
    const next = (todo.linkedNotes || []).filter((id) => id !== noteId);
    onUpdate({ ...todo, linkedNotes: next.length ? next : undefined });
  };

  const handleSpeak = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isPlaying) return;
    setIsPlaying(true);
    try {
        const textToSpeak = `${todo.text}. ${todo.description || ''}. ${todo.subtasks?.length ? 'Steps: ' + todo.subtasks.map(s => s.text).join(', ') : ''}`;
        const audioData = await speakText(textToSpeak);
        if (audioData) {
            const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
            const buffer = await ctx.decodeAudioData(audioData);
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.connect(ctx.destination);
            source.start(0);
            source.onended = () => setIsPlaying(false);
        } else {
            setIsPlaying(false);
        }
    } catch (e) {
        console.error(e);
        setIsPlaying(false);
    }
  };

  const getPriorityColor = (p?: Priority) => {
    switch(p) {
        case 'P1': return 'text-red-500';
        case 'P2': return 'text-orange-400';
        case 'P3': return 'text-blue-400';
        default: return 'text-slate-600';
    }
  };

  const cyclePriority = (e: React.MouseEvent) => {
      e.stopPropagation();
      const next: Record<string, Priority> = {
          'P1': 'P2',
          'P2': 'P3',
          'P3': 'P4',
          'P4': 'P1',
          'undefined': 'P1'
      };
      const current = todo.priority || 'P4';
      onUpdate({ ...todo, priority: next[current] });
  };

  const updateComplexity = (delta: number) => {
      const current = todo.complexity || 1;
      const newVal = Math.max(1, Math.min(10, current + delta));
      onUpdate({ ...todo, complexity: newVal });
  };

  const toggleSubtask = (id: string) => {
      const updatedSubtasks = (todo.subtasks || []).map(s => 
        s.id === id ? { ...s, completed: !s.completed } : s
      );
      onUpdate({ ...todo, subtasks: updatedSubtasks });
  };

  const deleteSubtask = (id: string) => {
      const updatedSubtasks = (todo.subtasks || []).filter(s => s.id !== id);
      onUpdate({ ...todo, subtasks: updatedSubtasks });
  };

  const addSubtask = () => {
      if (!newSubtask.trim()) return;
      const step: Subtask = {
          id: crypto.randomUUID(),
          text: newSubtask.trim(),
          completed: false
      };
      onUpdate({ ...todo, subtasks: [...(todo.subtasks || []), step] });
      setNewSubtask('');
  };

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const dateVal = e.target.value; // yyyy-mm-dd
      if (dateVal) {
          // Create date at noon to avoid timezone flips
          const [y, m, d] = dateVal.split('-').map(Number);
          const newDate = new Date(y, m - 1, d, 12, 0, 0);
          onUpdate({ ...todo, dueDate: newDate.getTime() });
      } else {
          onUpdate({ ...todo, dueDate: undefined });
      }
  };

  const handleAttachChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
      const selectedFiles = Array.from(e.target.files || []);
      e.target.value = '';
      if (!selectedFiles.length || !onAttachFiles) return;
      setIsAttaching(true);
      try {
          await onAttachFiles(todo.id, selectedFiles);
      } finally {
          setIsAttaching(false);
      }
  };

  const detailOnlyMobileClass = isMobileDetail ? '' : 'max-sm:hidden';
  const mobileSummaryMeta = [
      todo.dueDate ? new Date(todo.dueDate).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' }) : null,
      linkedNotes.length ? `${linkedNotes.length} nota${linkedNotes.length === 1 ? '' : 's'}` : null,
      attachments.length ? `${attachments.length} adjunto${attachments.length === 1 ? '' : 's'}` : null,
  ].filter((item): item is string => Boolean(item));
  const completedSubtasks = subtasks.filter((step) => step.completed).length;

  return (
    <div
      data-drop-scope="todo"
      data-drop-id={todo.id}
      className={`group w-full min-w-0 bg-slate-800/50 hover:bg-slate-800 p-3 rounded-xl border transition-all duration-200 mb-4 shadow-sm sm:p-4 ${
        isMobileDetail
          ? 'max-sm:mb-0 max-sm:rounded-2xl max-sm:border-slate-800 max-sm:bg-slate-900/80 max-sm:p-4 max-sm:shadow-xl'
          : 'max-sm:mb-0 max-sm:rounded-none max-sm:border-x-0 max-sm:border-t-0 max-sm:border-slate-800 max-sm:bg-transparent max-sm:p-4 max-sm:shadow-none max-sm:hover:bg-slate-900/40'
      } ${
        isDropTarget
          ? 'border-indigo-400 ring-2 ring-indigo-400/70'
          : 'border-slate-700/50 hover:border-slate-600'
      }`}
    >
      {isMobileDetail && (
        <div className="mb-4 flex items-center justify-between gap-3 sm:hidden">
          <button
            type="button"
            onClick={onCloseMobileDetail}
            className="rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-2 text-sm font-semibold text-slate-200 active:scale-95"
          >
            &lt; Tareas
          </button>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleSpeak}
              disabled={isPlaying}
              className={`rounded-xl border border-slate-800 bg-slate-950/70 p-2 transition-colors ${isPlaying ? 'text-primary-400 animate-pulse' : 'text-slate-300'}`}
              aria-label="Leer tarea"
            >
              <SpeakerIcon className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(todo.id)}
              className="rounded-xl border border-red-500/20 bg-red-500/10 p-2 text-red-300"
              aria-label="Eliminar tarea"
            >
              <TrashIcon className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}

      {/* Top Row: Title, Priority, Complexity */}
      <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            {/* Main Checkbox */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                onUpdate({ ...todo, completed: !todo.completed });
              }}
              className={`
                flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors duration-200 mt-0.5 max-sm:h-7 max-sm:w-7
                ${todo.completed 
                  ? 'bg-green-500 border-green-500' 
                  : 'border-slate-500 hover:border-primary-500 max-sm:border-rose-400'
                }
              `}
            >
              {todo.completed && <CheckIcon className="w-4 h-4 text-white" />}
            </button>

            <div className="flex min-w-0 w-full flex-col">
                <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
                    {/* Title */}
                    {!isMobileDetail && (
                      <button
                        type="button"
                        onClick={() => onOpenMobileDetail?.(todo.id)}
                        className="hidden min-w-0 flex-1 text-left max-sm:block"
                      >
                        <span className={`block break-words text-xl font-semibold leading-snug ${todo.completed ? 'line-through text-slate-500' : 'text-slate-100'}`}>
                          {todo.text || 'Tarea sin titulo'}
                        </span>
                        <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className={`font-semibold ${getPriorityColor(todo.priority || 'P4')}`}>{todo.priority || 'P4'}</span>
                          {mobileSummaryMeta.map((item) => (
                            <span key={item} className="rounded-full bg-slate-900 px-2 py-1">
                              {item}
                            </span>
                          ))}
                          {subtasks.length > 0 && (
                            <span className="rounded-full bg-slate-900 px-2 py-1">
                              {completedSubtasks}/{subtasks.length} pasos
                            </span>
                          )}
                        </span>
                        <span className="mt-3 inline-flex rounded-full bg-primary-600/15 px-3 py-1 text-xs font-semibold text-primary-200">
                          Tocar para ver detalle
                        </span>
                      </button>
                    )}
                    <input 
                        type="text"
                        value={todo.text}
                        onChange={(e) => onUpdate({ ...todo, text: e.target.value })}
                        className={`min-w-0 flex-[1_1_100%] bg-transparent border-none focus:outline-none text-base font-medium sm:flex-1 sm:text-lg max-sm:text-xl max-sm:leading-snug ${!isMobileDetail ? 'max-sm:hidden' : ''} ${todo.completed ? 'line-through text-slate-500' : 'text-slate-100'}`}
                    />
                    
                    {/* Complexity Counter */}
                    <div className="flex items-center bg-slate-900 rounded-lg border border-slate-700 hidden sm:flex">
                        <button 
                            onClick={() => updateComplexity(-1)}
                            className="px-2 py-1 text-slate-400 hover:text-white hover:bg-slate-700 rounded-l-lg border-r border-slate-800"
                        >
                            <ChevronDownIcon className="w-3 h-3" />
                        </button>
                        <span className="px-3 text-sm font-mono font-bold text-slate-200 w-8 text-center">
                            {todo.complexity || 1}
                        </span>
                         <button 
                            onClick={() => updateComplexity(1)}
                            className="px-2 py-1 text-slate-400 hover:text-white hover:bg-slate-700 rounded-r-lg border-l border-slate-800"
                        >
                             <ChevronUpIcon className="w-3 h-3" />
                        </button>
                    </div>

                    {/* Priority Flag */}
                    <button 
                        onClick={cyclePriority}
                        className={`flex items-center gap-1 rounded border border-transparent px-2 py-1 text-xs font-medium transition-colors hover:bg-slate-700 hover:border-slate-600 ${!isMobileDetail ? 'max-sm:hidden' : ''} ${getPriorityColor(todo.priority || 'P4')}`}
                        title="Change priority"
                    >
                        <FlagIcon className="w-3.5 h-3.5" />
                        {todo.priority || 'P4'}
                    </button>
                </div>

                {/* Date Row */}
                {todo.description && (
                    <p className="mt-1 line-clamp-1 text-sm text-slate-500 sm:hidden">
                        {todo.description}
                    </p>
                )}
                {todo.dueDate && (
                    <p className={`mt-1 flex items-center gap-1 text-sm text-rose-300 sm:hidden ${isMobileDetail ? 'hidden' : ''}`}>
                        <ClockIcon className="h-4 w-4" />
                        {new Date(todo.dueDate).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' })}
                    </p>
                )}
                <div className={`flex items-center gap-2 mt-1 ${detailOnlyMobileClass}`}>
                    <ClockIcon className="w-3 h-3 text-slate-500" />
                    <input 
                        type="date"
                        value={todo.dueDate ? new Date(todo.dueDate).toISOString().split('T')[0] : ''}
                        onChange={handleDateChange}
                        className="bg-transparent text-xs text-slate-400 hover:text-slate-200 focus:outline-none focus:text-white border-b border-transparent focus:border-slate-600 transition-colors w-28"
                    />
                </div>
            </div>
          </div>
          
          {/* Actions */}
           <div className="flex shrink-0 items-center gap-1 max-sm:hidden">
                <button 
                    onClick={handleSpeak}
                    disabled={isPlaying}
                    className={`p-2 rounded-lg hover:bg-slate-700 transition-colors ${isPlaying ? 'text-primary-400 animate-pulse' : 'text-slate-400 hover:text-primary-400'}`}
                >
                    <SpeakerIcon className="w-5 h-5" />
                </button>
                <button 
                onClick={() => onDelete(todo.id)}
                className="p-2 rounded-lg hover:bg-red-500/10 text-slate-400 hover:text-red-500 transition-colors"
                >
                <TrashIcon className="w-5 h-5" />
                </button>
            </div>
      </div>

      {/* Description Section */}
      <div className={`mt-3 pl-0 sm:pl-9 ${detailOnlyMobileClass}`}>
          {isMobileDetail && (
            <p className="mb-2 text-xs uppercase tracking-wider text-slate-500 sm:hidden">Descripcion</p>
          )}
          <div className="relative">
            <textarea
                value={todo.description || ''}
                onChange={(e) => onUpdate({ ...todo, description: e.target.value })}
                placeholder="Agrega una descripcion mas detallada..."
                className="w-full bg-slate-900/50 border border-slate-700/50 rounded-lg px-3 py-2 text-sm text-slate-300 placeholder:text-slate-600 focus:outline-none focus:border-slate-600 focus:bg-slate-900 transition-all resize-none min-h-[60px] max-sm:min-h-[116px]"
            />
          </div>
      </div>

      {/* Subtasks Section */}
      <div className={`mt-3 pl-0 sm:pl-9 ${detailOnlyMobileClass}`}>
         {isMobileDetail && (
            <p className="mb-2 text-xs uppercase tracking-wider text-slate-500 sm:hidden">Pasos</p>
         )}
         <div className="space-y-2">
            {subtasks.map((step, index) => (
                <div key={step.id} className="flex items-center gap-3 group/sub">
                    <span className="text-slate-600 font-mono text-xs w-4 text-right">{index + 1}.</span>
                    <button 
                        onClick={() => toggleSubtask(step.id)}
                        className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${step.completed ? 'bg-indigo-500 border-indigo-500' : 'border-slate-600 hover:border-indigo-400'}`}
                    >
                        {step.completed && <CheckIcon className="w-3 h-3 text-white" />}
                    </button>
                    <span className={`text-sm flex-1 ${step.completed ? 'line-through text-slate-500' : 'text-slate-300'}`}>
                        {step.text}
                    </span>
                    <button 
                        onClick={() => deleteSubtask(step.id)}
                        className="opacity-0 group-hover/sub:opacity-100 text-slate-500 hover:text-red-400"
                    >
                        <XMarkIcon className="w-4 h-4" />
                    </button>
                </div>
            ))}
         </div>

         {/* Add Subtask Input */}
         <div className="flex items-center gap-3 mt-2">
             <span className="w-4" /> {/* Spacer for numbering alignment */}
             <div className="relative flex-1">
                <input 
                    type="text"
                    value={newSubtask}
                    onChange={(e) => setNewSubtask(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addSubtask()}
                    placeholder="Add a step..."
                    className="w-full bg-transparent border-b border-slate-700/50 py-1 text-sm text-slate-300 focus:outline-none focus:border-indigo-500 placeholder:text-slate-600"
                />
                <button 
                    onClick={addSubtask}
                    className="absolute right-0 top-1 text-slate-500 hover:text-indigo-400"
                >
                    <PlusIcon className="w-4 h-4" />
                </button>
             </div>
         </div>
      </div>

      {/* Linked Notes Section */}
      {linkedNotes.length > 0 && (
        <div className={`mt-3 pl-0 sm:pl-9 ${detailOnlyMobileClass}`}>
          {isMobileDetail && (
            <p className="mb-2 text-xs uppercase tracking-wider text-slate-500 sm:hidden">Notas adheridas</p>
          )}
          <div className="flex flex-wrap gap-2">
            {linkedNotes.map((note) => (
              <div
                key={note.id}
                className="flex items-center gap-1 bg-slate-700/50 hover:bg-slate-700 rounded-lg px-2 py-1 text-xs text-slate-300 group"
              >
                <button
                  type="button"
                  onClick={() => onOpenNote?.(note.id)}
                  className="flex min-w-0 items-center gap-1 hover:text-indigo-200"
                  title={note.title}
                >
                  <DocumentIcon className="w-3 h-3 text-indigo-400" />
                  <span className="max-w-[10rem] truncate max-sm:max-w-[13rem]">{note.title}</span>
                  <span className="max-w-[8rem] truncate text-slate-500">({getFolderName(note.folderId)})</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    unlinkNote(note.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 ml-1"
                >
                  <XMarkIcon className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Link Note Button */}
      <div className={`mt-3 pl-0 sm:pl-9 ${detailOnlyMobileClass}`}>
        <button
          onClick={() => setIsLinkPickerOpen(!isLinkPickerOpen)}
          className="flex min-h-10 items-center gap-2 rounded-lg border border-indigo-500/20 bg-indigo-500/10 px-3 text-xs font-semibold text-indigo-300 hover:text-indigo-200"
        >
          <PlusIcon className="w-3 h-3" />
          Vincular nota
        </button>

        {isLinkPickerOpen && (
          <div className="mt-2 p-2 bg-slate-900/50 border border-slate-700/50 rounded-lg">
            <input
              type="text"
              value={linkQuery}
              onChange={(e) => setLinkQuery(e.target.value)}
              placeholder="Buscar nota..."
              className="w-full bg-slate-800 border border-slate-600 rounded px-2 py-1 text-sm text-slate-300 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
            <div className="mt-2 max-h-32 overflow-y-auto space-y-1">
              {notes
                .filter((note) => 
                  note.title.toLowerCase().includes(linkQuery.toLowerCase()) &&
                  !linkedNoteIds.includes(note.id)
                )
                .slice(0, 5)
                .map((note) => (
                  <button
                    key={note.id}
                    onClick={() => {
                      linkNote(note.id);
                      setIsLinkPickerOpen(false);
                      setLinkQuery('');
                    }}
                    className="w-full text-left text-xs text-slate-300 hover:bg-slate-700 rounded px-2 py-1 flex items-center gap-1"
                  >
                    <DocumentIcon className="w-3 h-3 text-indigo-400" />
                    <span className="min-w-0 truncate">{note.title}</span>
                    <span className="shrink-0 text-slate-500">({getFolderName(note.folderId)})</span>
                  </button>
                ))}
            </div>
          </div>
        )}

        {attachments.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {attachments.map((attachment) => (
              <div
                key={attachment.id}
                className="flex items-center gap-1 bg-slate-700/40 hover:bg-slate-700 rounded-lg px-2 py-1 text-xs text-slate-300 group max-sm:min-h-10 max-sm:px-3"
              >
                <button
                  onClick={() => onOpenAttachment?.(attachment)}
                  className="flex items-center gap-1 hover:text-indigo-200"
                  title={attachment.name}
                >
                  <DocumentIcon className="w-3 h-3 text-indigo-400" />
                  <span className="max-w-[180px] truncate">{attachment.name}</span>
                </button>
                <button
                  onClick={() => onDeleteAttachment?.(todo.id, attachment.id)}
                  className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-red-400 ml-1"
                  title="Quitar adjunto"
                >
                  <XMarkIcon className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.doc,.docx,application/pdf,text/plain,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            multiple
            className="hidden"
            onChange={handleAttachChange}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={!onAttachFiles || isAttaching}
            className="flex min-h-10 items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <DocumentIcon className="h-4 w-4 text-indigo-300" />
            {isAttaching ? 'Adjuntando...' : 'Adjuntar PDF/DOC'}
          </button>
        </div>
      </div>
    </div>
  );
};
