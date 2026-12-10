/**
 * Small bundled LibriVox catalog for demo mode. Browsers usually cannot call the LibriVox API
 * directly (CORS), so the demo searches this list instead of running the free-books Lambda.
 * Real public-domain recordings (https://librivox.org/pages/public-domain/), first 3 chapters only.
 * Playing them needs internet access to archive.org.
 */
export type DemoBook = {
  id: string;
  title: string;
  author: string;
  totaltime: string;
  sections: number;
  chapters: { title: string; url: string }[];
};

export const LIBRIVOX_DEMO: DemoBook[] = [
  {
    id: '567',
    title: 'Don Quijote 1',
    author: 'Miguel de Cervantes Saavedra',
    totaltime: '21:10:20',
    sections: 34,
    chapters: [
      { title: 'Tasa & El Rey', url: 'https://www.archive.org/download/don_quijote_vol1_0706_librivox/quijote_vol1_01_cervantes_64kb.mp3' },
      { title: 'Dedicación: Al Duque de Béjar & Prólogo', url: 'https://www.archive.org/download/don_quijote_vol1_0706_librivox/quijote_vol1_02_cervantes_64kb.mp3' },
      { title: 'Capítulo I-III', url: 'https://www.archive.org/download/don_quijote_vol1_0706_librivox/quijote_vol1_03_cervantes_64kb.mp3' },
    ],
  },
  {
    id: '9920',
    title: 'Platero y Yo',
    author: 'Juan Ramón Jiménez',
    totaltime: '01:38:35',
    sections: 8,
    chapters: [
      { title: 'Prólogo', url: 'https://archive.org/download/plateroyyo_1505_librivox/plateroyyo_00_jimenez_64kb.mp3' },
      { title: 'Estrofas 1-13', url: 'https://archive.org/download/plateroyyo_1505_librivox/plateroyyo_01_jimenez_64kb.mp3' },
      { title: 'Estrofas 14-23', url: 'https://archive.org/download/plateroyyo_1505_librivox/plateroyyo_02_jimenez_64kb.mp3' },
    ],
  },
  {
    id: '16285',
    title: 'Marianela',
    author: 'Benito Pérez Galdós',
    totaltime: '06:00:40',
    sections: 22,
    chapters: [
      { title: 'Perdido - Cap. I', url: 'https://www.archive.org/download/marianela_2104_librivox/marianela_01_perezgaldos_64kb.mp3' },
      { title: 'Guiado - Cap. II', url: 'https://www.archive.org/download/marianela_2104_librivox/marianela_02_perezgaldos_64kb.mp3' },
      { title: 'Un diálogo que servirá de exposición - Cap. III', url: 'https://www.archive.org/download/marianela_2104_librivox/marianela_03_perezgaldos_64kb.mp3' },
    ],
  },
];
