export interface SampleCourseDefinition {
  title: string;
  description: string;
  color: 'white' | 'black';
  pgn: string;
  /** Optional indices of lines to mark as already learned & due today so user can test Review immediately */
  preDueLineIndices?: number[];
}

export const SAMPLE_COURSES: SampleCourseDefinition[] = [
  {
    title: 'Apertura Italiana — Repertorio Agresivo',
    description:
      'Líneas clave con Blancas frente a 1...e5: Giuoco Piano central, Gambito Evans y Ataque Fegatello. Incluye comentarios, flechas tácticas y variantes del rival.',
    color: 'white',
    preDueLineIndices: [0, 2],
    pgn: `[Event "Italiana: Giuoco Piano — Ruptura Central d4"]
[Site "ChessRecall Studio"]
[Date "2026.11.20"]
[White "Repertorio Blancas"]
[Black "Giuoco Piano"]
[ChapterName "Cap. 1: Giuoco Piano — Ruptura c3 y d4"]
[Result "*"]

{ Bienvenido a la Apertura Italiana. Nuestro objetivo es controlar rápidamente el centro con c3 y d4 mientras presionamos la casilla débil f7. }
1. e4 e5 2. Nf3 Nc6 3. Bc4! { [%cal Gc4f7] Desarrollamos el alfil apuntando directamente al punto más vulnerable del flanco de rey negro: f7. } 3... Bc5 4. c3! { [%cal Gc3d4,Gd2d4] Preparamos la ruptura central d4 con ganancia de tiempo sobre el alfil de c5. } 4... Nf6 (4... d6 { Una respuesta pasiva que permite a las blancas tomar el centro de inmediato. } 5. d4! exd4 6. cxd4 Bb6 { [%cal Gc5b6] El alfil se retira, pero las blancas ya dominan el centro clásico con e4 y d4. } 7. Nc3 Nf6 8. O-O O-O 9. h3! { Evitamos ...Bg4 y consolidamos una ventaja espacial muy cómoda. }) 5. d4! exd4 6. cxd4 Bb4+ 7. Bd2! { Preferimos cambiar piezas manteniendo la iniciativa y el centro intacto antes que perder coordinación. } 7... Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3! { [%cal Gb3d5,Gb3f7,Gc4d5] Doble presión sobre d5 y f7. Las blancas obtienen un juego activo y fluido. } *

[Event "Italiana: Gambito Evans (4.b4!)"]
[Site "ChessRecall Studio"]
[Date "2026.11.20"]
[White "Repertorio Blancas"]
[Black "Gambito Evans"]
[ChapterName "Cap. 2: Gambito Evans — Sacrificio de Peón"]
[Result "*"]

{ El Gambito Evans sacrifica el peón b4 para ganar tiempos cruciales de desarrollo y construir un centro arrollador. }
1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. b4!? { [%cal Gb4c5,Gc2c3] ¡El famoso Gambito Evans! Desviamos al alfil negro para ejecutar c3 y d4 con máxima velocidad. } 4... Bxb4 (4... Bb6 { Si las negras declinan el gambito, ganamos espacio gratis en el flanco de dama. } 5. a4! { [%cal Ga4a5] Amenazamos encerrar el alfil con a5. } 5... a6 6. Nc3 Nf6 7. Nd5! { Aprovechamos las casillas oscuras debilitadas con una iniciativa muy molesta. }) 5. c3 Ba5 6. d4! { Golpeamos el centro inmediatamente antes de que el rey negro pueda enrocar. } 6... exd4 7. O-O! { No hay prisa por recapturar en d4; priorizamos la seguridad del rey y la columna e abierta. } 7... dxc3 8. Qb3! { [%cal Gb3f7,Gc4f7] Batería mortal sobre f7. Las negras deben defenderse con enorme precisión para sobrevivir. } *

[Event "Italiana: Defensa de los Dos Caballos"]
[Site "ChessRecall Studio"]
[Date "2026.11.20"]
[White "Repertorio Blancas"]
[Black "Dos Caballos"]
[ChapterName "Cap. 3: Dos Caballos — Ataque 4.Cg5"]
[Result "*"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5! { [%cal Gg5f7,Gc4f7] Ataque directo sobre f7. Las negras solo tienen una defensa realmente sólida: 4...d5. } 4... d5 5. exd5 Na5 (5... Nxd5?! { [%csl Rf7] Error clásico que permite el devastador Ataque Fegatello (Hígado Frito). } 6. Nxf7!! { [%cal Gf7d8,Gf7h8] Sacrificio temático que arrastra al rey negro al centro del tablero. } 6... Kxf7 7. Qf3+! Ke6 8. Nc3 { Presión imparable sobre el caballo clavado en d5. Las blancas tienen ataque ganador. }) 6. Bb5+! { Jaque intermedio clave para descoordinar las piezas menores negras. } 6... c6 7. dxc6 bxc6 8. Be2! { [%cal Ge2f3] Retirada profiláctica recomendada por los grandes maestros modernos: el alfil controla g4 y evita ataques en d3 o a4. } 8... h6 9. Nf3 e4 10. Ne5 { Las blancas mantienen su peón de ventaja con una estructura sólida. } *
`,
  },
  {
    title: 'Defensa Siciliana Najdorf — Fundamentos',
    description:
      'Repertorio dinámico con Negras contra 1.e4. Aprende las respuestas exactas al Ataque Inglés y a 6.Ag5 con el tablero orientado desde Negras.',
    color: 'black',
    preDueLineIndices: [0, 2],
    pgn: `[Event "Siciliana Najdorf: Ataque Inglés"]
[Site "ChessRecall Studio"]
[Date "2026.11.21"]
[White "Ataque Inglés"]
[Black "Repertorio Negras"]
[ChapterName "Cap. 1: Contra el Ataque Inglés (6.Ae3)"]
[Result "*"]

{ La Siciliana Najdorf (5...a6) es el arma más combativa contra 1.e4. Aquí entrenaremos desde el bando de las Negras. }
1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6! { [%csl Gb5] La jugada firma de Miguel Najdorf: controla b5, prepara ...e5 o ...b5 y mantiene total flexibilidad. } 6. Be3 e5! { [%cal Ge5d4] Ganamos espacio central expulsando al caballo de d4 y preparando ...Be6 y ...Be7. } 7. Nb3 Be6 8. f3 Be7 (8... h5 { Una opción moderna muy combativa para frenar el avance blanco g4. } 9. Qd2 Nbd7 10. O-O-O Rc8 { Contrajuego típico en la columna c semiabierta. }) 9. Qd2 O-O 10. O-O-O Nbd7 { Desarrollo armonioso: las negras preparan ...b5 y contrajuego sobre el enroque largo blanco. } *

[Event "Siciliana Najdorf: Variante 6.Ag5"]
[Site "ChessRecall Studio"]
[Date "2026.11.21"]
[White "Variante Ag5"]
[Black "Repertorio Negras"]
[ChapterName "Cap. 2: Esquema Sólido contra 6.Ag5"]
[Result "*"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Bg5 e6! { [%cal Ge6d5,Gf8e7] Cerramos la diagonal a2-g8 y preparamos ...Be7 para romper la clavada sin debilitar la estructura. } 7. f4 Be7 8. Qf3 Qc7 9. O-O-O Nbd7 { [%cal Gb7b5,Gc8b7] Las negras están listas para lanzar ...b5 y ...Bb7 con fuerte presión sobre e4. } *
`,
  },
];
