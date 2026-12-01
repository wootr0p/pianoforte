// Le sezioni libere: si vedono senza password.
// Le altre (area riservata) sono in sezioni.js, che sul sito pubblicato è cifrato.

export const PARTS = [
  { id: 4, title: 'Leggere lo spartito', note: 'Le note sul pentagramma, da riconoscere e da suonare.' },
];

export const SECTIONS = [
  {
    id: 'lettura-note', part: 4,
    title: 'Lettura delle note',
    summary: 'Leggere le note sullo spartito: tre note guida, e le altre si contano da lì.',
    games: [
      { href: '../giochi/riconosci-la-nota/', title: 'Riconosci la nota', desc: 'Una nota sul pentagramma: tocca il suo nome. Chiave di violino, di basso o miste.' },
      { href: '../giochi/lettura-live/', title: 'Lettura live', desc: 'Due note sul pentagramma doppio: suonale insieme, col pianoforte collegato via MIDI o col microfono.' },
    ],
    theory: `
      <h2>Tre note guida</h2>
      <p>Non serve imparare ogni nota a memoria: tieni a mente queste tre, e le altre le trovi contando.</p>
      <div class="pg-guide">
        <figure>
          <div data-widget="pentagramma" data-chiavi="violino" data-note="G4@violino" data-guida="1"></div>
          <figcaption><strong>Sol</strong> sulla 2ª riga dal basso, in chiave di violino: il ricciolo della chiave gira proprio lì.</figcaption>
        </figure>
        <figure>
          <div data-widget="pentagramma" data-chiavi="basso" data-note="F3@basso" data-guida="1"></div>
          <figcaption><strong>Fa</strong> sulla 4ª riga dal basso, in chiave di basso: i due puntini della chiave le stanno sopra e sotto.</figcaption>
        </figure>
        <figure>
          <div data-widget="pentagramma" data-chiavi="violino basso" data-note="C4@violino+-1.4 C4@basso+1.8" data-larghezza="13"></div>
          <figcaption><strong>Do centrale</strong> sul taglio addizionale fra le due chiavi: sotto il violino o sopra il basso, è lo stesso tasto.</figcaption>
        </figure>
      </div>
      <h2>Contare dalle note guida</h2>
      <p>Da una riga allo spazio vicino c’è la nota successiva; da una riga alla riga vicina si salta una nota.</p>
      <h2>Diesis, bemolli e armatura</h2>
      <p>Il diesis ♯ alza la nota di un semitono: è il tasto subito a destra. Il bemolle ♭ la abbassa: il tasto subito a sinistra. Il bequadro ♮ la riporta naturale.</p>
      <div class="pg-guide">
        <figure>
          <div data-widget="pentagramma" data-chiavi="violino" data-note="F#4@violino" data-armatura="2" data-larghezza="10.5"></div>
          <figcaption><strong>Armatura</strong> I segni dopo la chiave valgono per tutta la riga o lo spazio, in ogni ottava. In Re maggiore (Fa♯ e Do♯) questa nota è Fa♯.</figcaption>
        </figure>
      </div>
      <p>Nei giochi scegli quali diesis e bemolli accendere, o le scale su cui esercitarti: le note escono con l’armatura della scala.</p>
    `,
  },
];

export const INTRO = 'Giochi per imparare a leggere le note sullo spartito: riconoscerle a colpo d’occhio e suonarle sul pianoforte.';
