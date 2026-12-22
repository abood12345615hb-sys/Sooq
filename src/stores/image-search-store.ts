'use client';
import { create } from 'zustand';

/** صورة البحث الحالية. تبقى في ذاكرة الصفحة فقط ولا تُحفظ في الجهاز ولا في الخادم */
type State = { blob: Blob | null; preview: string | null; stamp: number; setImage: (b: Blob) => void };

export const useImageSearchStore = create<State>()((set, get) => ({
  blob: null, preview: null, stamp: 0,
  setImage: (blob) => {
    const old = get().preview;
    if (old) URL.revokeObjectURL(old);
    set({ blob, preview: URL.createObjectURL(blob), stamp: get().stamp + 1 });
  },
}));
