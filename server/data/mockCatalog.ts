import type { EpisodeItem, HlsStreamItem, MediaDetail, MediaItem, SeasonSummary } from '../../shared/types.js';

export const ANIME_ID_MAP: Record<
  number,
  { malId: number; tmdbId: number; tmdbType?: 'tv' | 'movie'; hasDub: boolean }
> = {
  16498: { malId: 16498, tmdbId: 1429, tmdbType: 'tv', hasDub: true }, // Attack on Titan
  113415: { malId: 40748, tmdbId: 95479, tmdbType: 'tv', hasDub: true }, // Jujutsu Kaisen
  154587: { malId: 52991, tmdbId: 209867, tmdbType: 'tv', hasDub: true }, // Frieren
  101922: { malId: 38000, tmdbId: 85937, tmdbType: 'tv', hasDub: true }, // Demon Slayer
  1535: { malId: 1535, tmdbId: 13916, tmdbType: 'tv', hasDub: true }, // Death Note
  21: { malId: 21, tmdbId: 37854, tmdbType: 'tv', hasDub: true }, // One Piece
  151807: { malId: 52299, tmdbId: 127532, tmdbType: 'tv', hasDub: true }, // Solo Leveling
  5114: { malId: 5114, tmdbId: 31911, tmdbType: 'tv', hasDub: true }, // Fullmetal Alchemist: Brotherhood
  171018: { malId: 57334, tmdbId: 240411, tmdbType: 'tv', hasDub: true }, // Dandadan
  21459: { malId: 31964, tmdbId: 65930, tmdbType: 'tv', hasDub: true }, // My Hero Academia
  145064: { malId: 51009, tmdbId: 95479, tmdbType: 'tv', hasDub: true }, // JJK S2
  21519: { malId: 32281, tmdbId: 372058, tmdbType: 'movie', hasDub: true }, // Your Name
  199: { malId: 199, tmdbId: 129, tmdbType: 'movie', hasDub: true }, // Spirited Away
  20954: { malId: 28851, tmdbId: 378064, tmdbType: 'movie', hasDub: true }, // A Silent Voice
  112151: { malId: 40456, tmdbId: 635302, tmdbType: 'movie', hasDub: true }, // Demon Slayer: Mugen Train
  131573: { malId: 48561, tmdbId: 810693, tmdbType: 'movie', hasDub: true }, // JUJUTSU KAISEN 0
  142770: { malId: 50594, tmdbId: 916224, tmdbType: 'movie', hasDub: true }, // Suzume
  578: { malId: 578, tmdbId: 12477, tmdbType: 'movie', hasDub: true }, // Grave of the Fireflies (1988)
  43: { malId: 43, tmdbId: 9323, tmdbType: 'movie', hasDub: true }, // Ghost in the Shell (1995)
  101302: { malId: 36946, tmdbId: 503314, tmdbType: 'movie', hasDub: true }, // Dragon Ball Super: Broly
  431: { malId: 431, tmdbId: 4935, tmdbType: 'movie', hasDub: true }, // Howl's Moving Castle
  106286: { malId: 38826, tmdbId: 568160, tmdbType: 'movie', hasDub: true }, // Weathering With You
  164: { malId: 164, tmdbId: 128, tmdbType: 'movie', hasDub: true }, // Princess Mononoke
  47: { malId: 47, tmdbId: 149, tmdbType: 'movie', hasDub: true }, // Akira
  171627: { malId: 57555, tmdbId: 1218925, tmdbType: 'movie', hasDub: true }, // Chainsaw Man: Reze Arc
  178788: { malId: 59192, tmdbId: 1311031, tmdbType: 'movie', hasDub: true }, // Demon Slayer: Infinity Castle
};

export const MOCK_MOVIES: MediaItem[] = [
  {
    id: 'movie:157336',
    externalId: '157336',
    source: 'mock',
    mediaType: 'movie',
    title: 'Interstellar',
    originalTitle: 'Interstellar',
    overview:
      'The adventures of a group of explorers who make use of a newly discovered wormhole to surpass the limitations on human space travel and conquer the vast distances involved in an interstellar voyage.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/xJHokMbljvjADYdit5fK5VQsXEG.jpg',
    releaseYear: 2014,
    rating: 8.4,
    genres: ['Sci-Fi', 'Adventure', 'Drama'],
    popularity: 98.4,
    tmdbId: 157336,
    imdbId: 'tt0816692',
    status: 'Released',
  },
  {
    id: 'movie:693134',
    externalId: '693134',
    source: 'mock',
    mediaType: 'movie',
    title: 'Dune: Part Two',
    originalTitle: 'Dune: Part Two',
    overview:
      'Follow the mythic journey of Paul Atreides as he unites with Chani and the Fremen while on a path of revenge against the conspirators who destroyed his family.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/xOMo8BRK7PfcJv9JCnx7s5hj0PX.jpg',
    releaseYear: 2024,
    rating: 8.2,
    genres: ['Sci-Fi', 'Adventure'],
    popularity: 96.1,
    tmdbId: 693134,
    imdbId: 'tt15239678',
    status: 'Released',
  },
  {
    id: 'movie:569094',
    externalId: '569094',
    source: 'mock',
    mediaType: 'movie',
    title: 'Spider-Man: Across the Spider-Verse',
    originalTitle: 'Spider-Man: Across the Spider-Verse',
    overview:
      'After reuniting with Gwen Stacy, Brooklyn’s full-time, friendly neighborhood Spider-Man is catapulted across the Multiverse, where he encounters the Spider Society.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/8Vt6mWEReuy4Of61Lnj5Xj704m8.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/4HodYYKEIsGOdinkGi2Ucz6X9i0.jpg',
    releaseYear: 2023,
    rating: 8.4,
    genres: ['Animation', 'Action', 'Adventure'],
    popularity: 92.8,
    tmdbId: 569094,
    imdbId: 'tt9362722',
    status: 'Released',
  },
  {
    id: 'movie:155',
    externalId: '155',
    source: 'mock',
    mediaType: 'movie',
    title: 'The Dark Knight',
    originalTitle: 'The Dark Knight',
    overview:
      'Batman raises the stakes in his war on crime. With the help of Lt. Jim Gordon and District Attorney Harvey Dent, Batman sets out to dismantle the remaining criminal organizations.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/qJ2tW6WMUDux911r6m7haRef0WH.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/dqK9Hag1054tghRQSqLSfrkvQnA.jpg',
    releaseYear: 2008,
    rating: 8.5,
    genres: ['Action', 'Crime', 'Drama'],
    popularity: 91.5,
    tmdbId: 155,
    imdbId: 'tt0468569',
    status: 'Released',
  },
  {
    id: 'movie:27205',
    externalId: '27205',
    source: 'mock',
    mediaType: 'movie',
    title: 'Inception',
    originalTitle: 'Inception',
    overview:
      'Cobb, a skilled thief who commits corporate espionage by infiltrating the subconscious of his targets, is offered a chance to regain his old life as payment for a task considered impossible.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/oYuLEt3zVCKq57qu2F8dT7NIa6f.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg',
    releaseYear: 2010,
    rating: 8.4,
    genres: ['Sci-Fi', 'Action', 'Thriller'],
    popularity: 89.2,
    tmdbId: 27205,
    imdbId: 'tt1375666',
    status: 'Released',
  },
  {
    id: 'movie:872585',
    externalId: '872585',
    source: 'mock',
    mediaType: 'movie',
    title: 'Oppenheimer',
    originalTitle: 'Oppenheimer',
    overview:
      'The story of J. Robert Oppenheimer’s role in the development of the atomic bomb during World War II.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/8Gxv8gSFCU0XGDykEGv7zR1n2ua.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/fm6KqXpk3M2HVveHwCrBSSBaO0V.jpg',
    releaseYear: 2023,
    rating: 8.1,
    genres: ['Drama', 'History'],
    popularity: 88.4,
    tmdbId: 872585,
    imdbId: 'tt15398776',
    status: 'Released',
  },
  {
    id: 'movie:496243',
    externalId: '496243',
    source: 'mock',
    mediaType: 'movie',
    title: 'Parasite',
    originalTitle: '기생충',
    overview:
      'All unemployed, Ki-taek’s family takes peculiar interest in the wealthy and glamorous Parks for their livelihood until they get entangled in an unexpected incident.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/7IiTTgloJzvGI1TAYymCfbfl3vT.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/TU9NIjwzjoKPwQHoHshkFcQUCG.jpg',
    releaseYear: 2019,
    rating: 8.5,
    genres: ['Thriller', 'Drama', 'Comedy'],
    popularity: 86.7,
    tmdbId: 496243,
    imdbId: 'tt6751668',
    status: 'Released',
  },
  {
    id: 'movie:335984',
    externalId: '335984',
    source: 'mock',
    mediaType: 'movie',
    title: 'Blade Runner 2049',
    originalTitle: 'Blade Runner 2049',
    overview:
      'Thirty years after the events of the first film, a new blade runner, LAPD Officer K, unearths a long-buried secret that has the potential to plunge what’s left of society into chaos.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/gajva2L0rPYkEWjzgFlBXCAVBE5.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/ilRyazdMJwN05exqhwK4tMKBYZs.jpg',
    releaseYear: 2017,
    rating: 7.6,
    genres: ['Sci-Fi', 'Drama', 'Mystery'],
    popularity: 84.3,
    tmdbId: 335984,
    imdbId: 'tt1856101',
    status: 'Released',
  },
];

export const MOCK_SERIES: MediaItem[] = [
  {
    id: 'tv:1396',
    externalId: '1396',
    source: 'mock',
    mediaType: 'tv',
    title: 'Breaking Bad',
    originalTitle: 'Breaking Bad',
    overview:
      'Walter White, a New Mexico chemistry teacher, is diagnosed with Stage III cancer and given a prognosis of only two years left to live. He partners with a former student to secure his family’s future.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/ztkUQFLlC19CCMYHW9o1zWhJRNq.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/tsRy63Mu5cu8etL1X7ZLyf7UP1M.jpg',
    releaseYear: 2008,
    rating: 8.9,
    genres: ['Drama', 'Crime', 'Thriller'],
    popularity: 97.2,
    tmdbId: 1396,
    imdbId: 'tt0903747',
    seasonsCount: 5,
    episodesCount: 62,
    status: 'Ended',
  },
  {
    id: 'tv:95396',
    externalId: '95396',
    source: 'mock',
    mediaType: 'tv',
    title: 'Severance',
    originalTitle: 'Severance',
    overview:
      'Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives. When a mysterious colleague appears outside of work, it begins a journey to discover the truth.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/pPHpeI2X1qEd1CS1SeyrdhZ4qnT.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/ixgFmf1X59PUasa2TLSWMW8LIC0.jpg',
    releaseYear: 2022,
    rating: 8.4,
    genres: ['Sci-Fi', 'Mystery', 'Drama'],
    popularity: 95.8,
    tmdbId: 95396,
    imdbId: 'tt11280740',
    seasonsCount: 2,
    episodesCount: 19,
    status: 'Returning Series',
  },
  {
    id: 'tv:94605',
    externalId: '94605',
    source: 'mock',
    mediaType: 'tv',
    title: 'Arcane',
    originalTitle: 'Arcane',
    overview:
      'Amid the stark discord of twin cities Piltover and Zaun, two sisters fight on rival sides of a war between magic technologies and clashing convictions.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/fqldf2t8ztc9aiwn3k6mlX3tvRT.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/q8eejQcg1bAqImEV8jh8RtBD4uH.jpg',
    releaseYear: 2021,
    rating: 8.8,
    genres: ['Animation', 'Sci-Fi', 'Action'],
    popularity: 94.1,
    tmdbId: 94605,
    imdbId: 'tt11126994',
    seasonsCount: 2,
    episodesCount: 18,
    status: 'Ended',
  },
  {
    id: 'tv:100088',
    externalId: '100088',
    source: 'mock',
    mediaType: 'tv',
    title: 'The Last of Us',
    originalTitle: 'The Last of Us',
    overview:
      'Twenty years after modern civilization has been destroyed, Joel, a hardened survivor, is hired to smuggle Ellie, a 14-year-old girl, out of an oppressive quarantine zone.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/uKvVjHNqB5VmOrdxqAt2F7J78ED.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/uDgy6hyPd82kOHh6I95FLtLnj6p.jpg',
    releaseYear: 2023,
    rating: 8.6,
    genres: ['Drama', 'Sci-Fi', 'Action'],
    popularity: 93.4,
    tmdbId: 100088,
    imdbId: 'tt3581920',
    seasonsCount: 2,
    episodesCount: 16,
    status: 'Returning Series',
  },
  {
    id: 'tv:126308',
    externalId: '126308',
    source: 'mock',
    mediaType: 'tv',
    title: 'Shōgun',
    originalTitle: 'Shōgun',
    overview:
      'In Japan in the year 1600, at the dawn of a century-defining civil war, Lord Yoshii Toranaga is fighting for his life as his enemies on the Council of Regents unite against him.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/7O4iVfOMQmdCSxhOg1WnzG1AgYT.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/5zmiBoMzeeVdQ62no55JOJMY498.jpg',
    releaseYear: 2024,
    rating: 8.5,
    genres: ['Drama', 'History', 'War'],
    popularity: 91.2,
    tmdbId: 126308,
    imdbId: 'tt2788316',
    seasonsCount: 1,
    episodesCount: 10,
    status: 'Returning Series',
  },
  {
    id: 'tv:66732',
    externalId: '66732',
    source: 'mock',
    mediaType: 'tv',
    title: 'Stranger Things',
    originalTitle: 'Stranger Things',
    overview:
      'When a young boy vanishes, a small town uncovers a mystery involving secret experiments, terrifying supernatural forces, and one strange little girl.',
    posterUrl: 'https://image.tmdb.org/t/p/w500/49WJfeN0moxb9IPfGn8AIqMGskD.jpg',
    backdropUrl: 'https://image.tmdb.org/t/p/w1280/56v2KjBlU4XaOv9rVYEQypROD7P.jpg',
    releaseYear: 2016,
    rating: 8.6,
    genres: ['Sci-Fi', 'Mystery', 'Drama'],
    popularity: 90.0,
    tmdbId: 66732,
    imdbId: 'tt4574334',
    seasonsCount: 4,
    episodesCount: 34,
    status: 'Returning Series',
  },
];

export const MOCK_ANIME: MediaItem[] = [
  {
    id: 'anime:154587',
    externalId: '154587',
    source: 'mock',
    mediaType: 'anime',
    title: "Frieren: Beyond Journey's End",
    originalTitle: '葬送のフリーレン',
    overview:
      'After a ten-year quest to defeat the Demon King alongside the Hero Himmel, the elven mage Frieren embarks on a quiet journey to understand humanity and mortality.',
    posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-gHSlaqzndfar.jpg',
    backdropUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg',
    releaseYear: 2023,
    rating: 9.1,
    genres: ['Adventure', 'Drama', 'Fantasy'],
    popularity: 99.1,
    anilistId: 154587,
    malId: 52991,
    tmdbId: 209867,
    seasonsCount: 1,
    episodesCount: 28,
    status: 'FINISHED',
    hasDub: true,
    format: 'TV',
  },
  {
    id: 'anime:16498',
    externalId: '16498',
    source: 'mock',
    mediaType: 'anime',
    title: 'Attack on Titan',
    originalTitle: '進撃の巨人',
    overview:
      'Centuries ago, mankind was slaughtered to near extinction by monstrous humanoid creatures called Titans, forcing humans to hide behind enormous concentric walls.',
    posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-73IhOXpJZiMF.jpg',
    backdropUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
    releaseYear: 2013,
    rating: 8.5,
    genres: ['Action', 'Drama', 'Fantasy'],
    popularity: 97.5,
    anilistId: 16498,
    malId: 16498,
    tmdbId: 1429,
    seasonsCount: 4,
    episodesCount: 25,
    status: 'FINISHED',
    hasDub: true,
    format: 'TV',
  },
  {
    id: 'anime:113415',
    externalId: '113415',
    source: 'mock',
    mediaType: 'anime',
    title: 'JUJUTSU KAISEN',
    originalTitle: '呪術廻戦',
    overview:
      'A boy fights for the right death after swallowing a cursed talisman—the finger of a demon—and becoming cursed himself, enrolling in Tokyo Jujutsu High.',
    posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-bbBWj4pEFseh.jpg',
    backdropUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
    releaseYear: 2020,
    rating: 8.6,
    genres: ['Action', 'Supernatural', 'Drama'],
    popularity: 96.4,
    anilistId: 113415,
    malId: 40748,
    tmdbId: 95479,
    seasonsCount: 2,
    episodesCount: 24,
    status: 'FINISHED',
    hasDub: true,
    format: 'TV',
  },
  {
    id: 'anime:151807',
    externalId: '151807',
    source: 'mock',
    mediaType: 'anime',
    title: 'Solo Leveling',
    originalTitle: '俺だけレベルアップな件',
    overview:
      'In a world where hunters with magical abilities battle deadly monsters, notoriously weak hunter Sung Jinwoo discovers a hidden system that allows him to level up infinitely.',
    posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx151807-it355ZgzquSi.png',
    backdropUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37MggClfSJtx.jpg',
    releaseYear: 2024,
    rating: 8.3,
    genres: ['Action', 'Adventure', 'Fantasy'],
    popularity: 95.2,
    anilistId: 151807,
    malId: 52299,
    tmdbId: 127532,
    seasonsCount: 1,
    episodesCount: 12,
    status: 'FINISHED',
    hasDub: true,
    format: 'TV',
  },
  {
    id: 'anime:101922',
    externalId: '101922',
    source: 'mock',
    mediaType: 'anime',
    title: 'Demon Slayer: Kimetsu no Yaiba',
    originalTitle: '鬼滅の刃',
    overview:
      'After his family is brutally murdered and his sister turned into a demon, Tanjiro Kamado becomes a demon slayer to avenge them and find a cure.',
    posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-WBsBl0ClmgYL.jpg',
    backdropUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-YfZhKBUDDS6L.jpg',
    releaseYear: 2019,
    rating: 8.4,
    genres: ['Action', 'Adventure', 'Supernatural'],
    popularity: 94.0,
    anilistId: 101922,
    malId: 38000,
    tmdbId: 85937,
    seasonsCount: 4,
    episodesCount: 26,
    status: 'FINISHED',
    hasDub: true,
    format: 'TV',
  },
  {
    id: 'anime:5114',
    externalId: '5114',
    source: 'mock',
    mediaType: 'anime',
    title: 'Fullmetal Alchemist: Brotherhood',
    originalTitle: '鋼の錬金術師 FULLMETAL ALCHEMIST',
    overview:
      'Two brothers lose parts of their bodies in a failed alchemical ritual and set out in search of the Philosopher’s Stone to restore what they lost.',
    posterUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx5114-KJTQz9AIm6Wk.jpg',
    backdropUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/5114-q0V5URebphSG.jpg',
    releaseYear: 2009,
    rating: 9.0,
    genres: ['Action', 'Adventure', 'Drama', 'Fantasy'],
    popularity: 93.1,
    anilistId: 5114,
    malId: 5114,
    tmdbId: 31911,
    seasonsCount: 1,
    episodesCount: 64,
    status: 'FINISHED',
    hasDub: true,
    format: 'TV',
  },
];

export const DEMO_HLS_STREAMS: HlsStreamItem[] = [
  {
    id: 'hls-bbb',
    title: 'Big Buck Bunny (Adaptive 1080p HLS)',
    description:
      'Public Mux multi-bitrate fMP4 HLS test stream — ideal for verifying adaptive quality switching, seeking, and zero-ad native playback in hls.js.',
    streamUrl: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    posterUrl: 'https://image.tmdb.org/t/p/w1280/xJHokMbljvjADYdit5fK5VQsXEG.jpg',
    category: 'demo',
    durationLabel: '09:56',
    tags: ['Adaptive ABR', 'HLS.js', '1080p', 'Public Demo'],
  },
  {
    id: 'hls-tears',
    title: 'Tears of Steel (Sci-Fi Short HLS)',
    description:
      'Blender Foundation open sci-fi short film served over Unified Streaming HLS with multiple quality tiers.',
    streamUrl: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
    posterUrl: 'https://image.tmdb.org/t/p/w1280/ilRyazdMJwN05exqhwK4tMKBYZs.jpg',
    category: 'demo',
    durationLabel: '12:14',
    tags: ['Sci-Fi', 'Blender Open Movie', 'Multi-Bitrate'],
  },
  {
    id: 'hls-bipbop',
    title: 'Apple BipBop Advanced (fMP4 HLS)',
    description:
      'Apple’s reference HLS stream featuring clean multi-rendition switching and fast low-latency startup.',
    streamUrl: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    posterUrl: 'https://image.tmdb.org/t/p/w1280/8ZTVqvKDQ8emSGUEMjsS4yHAwrp.jpg',
    category: 'demo',
    durationLabel: '30:00',
    tags: ['fMP4', 'Reference Stream', 'Apple HLS'],
  },
];

export const ALL_MOCK_MEDIA: MediaItem[] = [...MOCK_MOVIES, ...MOCK_SERIES, ...MOCK_ANIME];

export function buildMockDetail(item: MediaItem, seasonNumber = 1): MediaDetail {
  const seasons: SeasonSummary[] = [];
  const episodes: EpisodeItem[] = [];

  if (item.mediaType === 'tv') {
    const count = Math.max(1, item.seasonsCount ?? 1);
    for (let s = 1; s <= count; s++) {
      seasons.push({
        seasonNumber: s,
        name: `Season ${s}`,
        episodeCount: s === 1 ? Math.min(10, item.episodesCount ?? 10) : 10,
      });
    }
    const epCount = seasons.find((s) => s.seasonNumber === seasonNumber)?.episodeCount ?? 10;
    for (let e = 1; e <= epCount; e++) {
      episodes.push({
        episodeNumber: e,
        seasonNumber,
        title: `Episode ${e}`,
        overview: `${item.title} — Season ${seasonNumber}, Episode ${e}. Add your TMDB_API_KEY in .env to load official episode titles and synopses.`,
      });
    }
  } else if (item.mediaType === 'anime') {
    const epCount = Math.min(Math.max(1, item.episodesCount ?? 12), 100);
    seasons.push({
      seasonNumber: 1,
      name: 'Episodes',
      episodeCount: epCount,
    });
    for (let e = 1; e <= epCount; e++) {
      episodes.push({
        episodeNumber: e,
        seasonNumber: 1,
        title: `Episode ${e}`,
        overview: `${item.title} — Episode ${e} (${item.hasDub ? 'SUB & DUB available' : 'SUB'}).`,
      });
    }
  }

  return {
    ...item,
    seasons,
    episodes,
  };
}
