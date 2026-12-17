/* EpiScope — provenance.js (v1.1.0) : d'où vient chaque résultat affiché, sans dépendance au DOM (testable sous Node).
 *
 *   Chaque calcul enregistré (EI, cEI, PEI, h², empreinte, EM, pointes / HFO, sources, sommeil, jeu importé…) laisse un
 *   enregistrement immuable dans d.results (store.addResult) :
 *     { id, method, methodVersion, app: { version, build }, created, by,
 *       scope: { explorationId, recordingId, seizureId, slot }, inputs: [...], params, outputs: { values, summary }, status,
 *       supersedes, legacy }
 *   Recalculer crée un nouvel enregistrement (l'ancien passe « superseded » et reste consultable) ; le jeu d'Analyses (ex.quant)
 *   affiché porte q.resultId. Une méthode change de version dès que sa sortie peut changer pour une même entrée : les tests
 *   « dorés » (tools/tests/test_methods_golden.mjs) échouent tant que la version ici n'est pas montée.
 *   Rejouer un ancien calcul : rouvrir l'EpiScope.html de la version notée (Releases GitHub) sur le même tracé (empreinte). */
(function (factory) {
  const G = typeof window !== 'undefined' ? (window.SV = window.SV || {}) : (globalThis.SV = globalThis.SV || {});
  factory(G);
  (G._factories = G._factories || {}).provenance = factory;
})(function (SV) {
  'use strict';
  /** méthodes et versions (MAJEUR : définition changée ; MINEUR : réglage par défaut ou traitement changé ; CORRECTIF : erreur
   *  corrigée qui change certains résultats). Toute montée de version : ligne « Méthodes » du CHANGELOG. */
  /** level (ligne v4, marques de confiance) : 'verified' = comparée à son implémentation de référence ; 'reimpl' = publiée, réécrite,
   *  pas encore comparée ; 'variant' = adaptation ou heuristique propre à EpiScope. Un niveau ne monte à 'verified' qu'avec un
   *  test de comparaison dans le dépôt. */
  /** on (ligne v4, tableau des résultats) : 'ict' = la méthode porte sur une crise, 'inter' = sur un tracé hors crise ; absent = les deux */
  /** réglages communs aux deux sources d'un début de crise (scalp : esz ; SEEG : src) */
  const SRC_PARAMS = [
    {
      k: 'off',
      group: 'w',
      kind: 'number',
      label: 'décalage',
      name: 'décalage après le début',
      unit: 's',
      def: 0,
      step: 0.5,
      live: true,
      help: 'Début de la fenêtre, compté du début de crise marqué',
    },
    {
      k: 'len',
      group: 'w',
      kind: 'number',
      label: 'durée',
      name: 'durée de la fenêtre',
      unit: 's',
      def: 2,
      min: 0.5,
      step: 0.5,
      live: true,
      help: 'Durée de la fenêtre analysée',
    },
    {
      k: 'band',
      group: 'w',
      kind: 'select',
      label: 'bande',
      def: 'auto',
      options: [
        ['auto', 'fréquence dominante'],
        ['man', 'manuelle'],
      ],
      help: 'Bande du filtre : autour de la fréquence dominante de la fenêtre, ou choisie',
    },
    {
      k: 'f1',
      group: 'w',
      kind: 'number',
      label: 'de',
      name: 'bande, bas',
      unit: 'Hz',
      def: 4,
      min: 0.1,
      step: 0.5,
      when: P => P.band !== 'auto',
      help: 'Borne basse de la bande manuelle',
    },
    {
      k: 'f2',
      group: 'w',
      kind: 'number',
      label: 'à',
      name: 'bande, haut',
      unit: 'Hz',
      def: 8,
      min: 0.5,
      step: 0.5,
      when: P => P.band !== 'auto',
      help: 'Borne haute de la bande manuelle',
    },
  ];
  const METHODS = {
    ei: {
      v: '1.0.0',
      on: 'ict',
      label: 'EI',
      ref: 'Bartolomei, Chauvel, Wendling, Brain 2008',
      level: 'reimpl',
      levelWhy: 'réécrit d’après l’article ; comparaison avec le module d’AnyWave à faire',
      groups: { ph: 'Page–Hinkley', er: 'Rapport d’énergie' },
      params: [
        {
          k: 'nu',
          group: 'ph',
          kind: 'range',
          label: 'ν biais',
          name: 'biais ν',
          def: 0.5,
          min: 0.05,
          max: 3,
          step: 0.05,
          digits: 2,
          live: true,
          help: 'Biais ν (unités d’ER) : augmenter pour ne détecter que les hausses franches',
        },
        {
          k: 'lambda',
          group: 'ph',
          kind: 'range',
          label: 'λ seuil',
          name: 'seuil λ',
          def: 8,
          min: 0.5,
          max: 40,
          step: 0.5,
          digits: 1,
          live: true,
          help: 'Seuil λ (ER × s) : augmenter pour retarder ou éviter les détections',
        },
        {
          k: 'tau',
          group: 'ph',
          kind: 'number',
          label: 'τ',
          unit: 's',
          def: 1,
          min: 0.1,
          step: 0.5,
          help: 'Constante τ ajoutée au délai (s)',
        },
        {
          k: 'H',
          group: 'ph',
          kind: 'number',
          label: 'H',
          unit: 's',
          def: 5,
          min: 0.5,
          step: 0.5,
          help: 'Durée H d’intégration de l’ER après la détection (s)',
        },
        {
          k: 'win',
          group: 'er',
          kind: 'select',
          label: 'D',
          name: 'fenêtre D',
          unit: 's',
          def: 1,
          options: [
            [0.5, '0,5 s'],
            [1, '1,0 s'],
            [2, '2,0 s'],
          ],
          help: 'Durée D sur laquelle le périodogramme est moyenné',
        },
        {
          k: 'line',
          group: 'er',
          kind: 'select',
          label: 'secteur',
          unit: 'Hz',
          def: 50,
          options: [
            [50, '50 Hz'],
            [60, '60 Hz'],
            [0, 'aucun'],
          ],
          help: 'Fréquence du secteur, dont les raies sont exclues',
        },
      ],
    },
    cei: {
      v: '1.1.0',
      on: 'ict',
      label: 'cEI',
      ref: 'Balatskaya et al., Clin Neurophysiol 2020',
      level: 'reimpl',
      levelWhy: 'réécrit d’après l’article ; comparaison avec le module d’AnyWave à faire',
      groups: { g: 'Graphe', h: 'Réglages de h²' },
      params: [
        {
          k: 'thr',
          group: 'g',
          kind: 'range',
          label: 'seuil h²',
          def: 0.2,
          min: 0.05,
          max: 0.6,
          step: 0.01,
          digits: 2,
          live: true,
          help: 'Seuil de h² pour qu’une connexion compte (graphe de chaque fenêtre)',
        },
        {
          k: 'ezn',
          group: 'g',
          kind: 'range',
          label: 'surligné ≥',
          name: 'surligné à partir de',
          def: 0.6,
          min: 0.2,
          max: 0.9,
          step: 0.05,
          digits: 2,
          live: true,
          help: 'Valeur de cEI surlignée (zone épileptogène)',
        },
        {
          k: 'lo',
          group: 'h',
          kind: 'number',
          label: 'bande',
          name: 'bande, bas',
          unit: 'Hz',
          def: 12,
          min: 0.5,
          step: 1,
          help: 'Borne basse de la bande filtrée avant h²',
        },
        {
          k: 'hi',
          group: 'h',
          kind: 'number',
          label: 'à',
          name: 'bande, haut',
          unit: 'Hz',
          def: 45,
          min: 2,
          step: 1,
          help: 'Borne haute de la bande filtrée avant h²',
        },
        {
          k: 'win',
          group: 'h',
          kind: 'number',
          label: 'fenêtre',
          unit: 's',
          def: 3,
          min: 1,
          step: 0.5,
          help: 'Durée de chaque fenêtre de h²',
        },
        {
          k: 'step',
          group: 'h',
          kind: 'number',
          label: 'pas',
          unit: 's',
          def: 0.5,
          min: 0.125,
          step: 0.25,
          help: 'Décalage entre deux fenêtres',
        },
        {
          k: 'lag',
          group: 'h',
          kind: 'number',
          label: 'délai max',
          unit: 's',
          def: 0.1,
          min: 0,
          step: 0.02,
          help: 'Plus grand délai exploré entre deux voies',
        },
      ],
    },
    pei: {
      v: '1.0.0',
      on: 'ict',
      label: 'PEI',
      ref: 'Bratu et al., Epilepsia 2024',
      level: 'reimpl',
      levelWhy: 'réécrit d’après l’article',
      groups: { w: 'Périodes', e: 'Entropie de permutation' },
      params: [
        {
          k: 'pre',
          group: 'w',
          kind: 'number',
          label: 'préictal',
          name: 'avant le début',
          unit: 's',
          def: 60,
          min: 10,
          step: 5,
          help: 'Durée de la période préictale, avant le début de crise',
        },
        {
          k: 'post',
          group: 'w',
          kind: 'number',
          label: 'postictal',
          name: 'après la fin',
          unit: 's',
          def: 60,
          min: 10,
          step: 5,
          help: 'Durée de la période postictale, après la fin de crise',
        },
        {
          k: 'thr',
          group: 'w',
          kind: 'range',
          label: 'surligné ≥',
          name: 'surligné à partir de',
          def: 0.72,
          min: 0.3,
          max: 0.95,
          step: 0.01,
          digits: 2,
          live: true,
          help: 'Valeur de PEI surlignée',
        },
        {
          k: 'D',
          group: 'e',
          kind: 'select',
          label: 'dimension D',
          def: 3,
          options: [
            [3, '3'],
            [4, '4'],
            [5, '5'],
          ],
          help: 'Longueur des motifs ordinaux',
        },
        {
          k: 'tauMode',
          group: 'e',
          kind: 'select',
          label: 'délai τ',
          name: 'choix de τ',
          def: 'auto',
          options: [
            ['auto', 'auto'],
            ['manual', 'manuel'],
          ],
          help: 'Écart entre les échantillons d’un motif : choisi d’après l’échantillonnage, ou réglé à la main',
        },
        {
          k: 'tau',
          group: 'e',
          kind: 'number',
          label: 'τ',
          unit: 'éch.',
          def: 1,
          min: 1,
          step: 1,
          when: P => P.tauMode === 'manual',
          help: 'Écart entre les échantillons d’un motif, en échantillons',
        },
        {
          k: 'gm',
          group: 'e',
          kind: 'check',
          label: 'normaliser sur les plots en substance grise',
          name: 'substance grise connue',
          def: true,
          help: 'Les plots hors cortex (substance blanche, LCR, hors cerveau) reçoivent une valeur mais ne servent pas à la normalisation — comme les montages « substance grise » de l’article',
        },
        {
          k: 'artRms',
          group: 'e',
          kind: 'number',
          label: 'artefact ≥',
          name: 'rejet d’artéfact, amplitude',
          unit: '× RMS',
          def: 20,
          min: 3,
          step: 1,
          help: 'Fenêtre écartée si sa RMS dépasse ce multiple de la RMS préictale médiane et que la variance est surtout lente (artefact de mouvement)',
        },
        {
          k: 'win',
          group: 'e',
          kind: 'number',
          label: 'fenêtre',
          unit: 's',
          def: 5,
          min: 1,
          step: 0.5,
          help: 'Durée de chaque fenêtre d’entropie',
        },
        {
          k: 'step',
          group: 'e',
          kind: 'number',
          label: 'pas',
          unit: 's',
          def: 2.5,
          min: 0.25,
          step: 0.5,
          help: 'Décalage entre deux fenêtres',
        },
      ],
    },
    h2: {
      v: '1.0.0',
      label: 'h²',
      ref: 'Wendling 2001 ; Lagarde 2018',
      level: 'reimpl',
      levelWhy: 'réécrit d’après les articles',
      groups: { b: 'Bande', t: 'Seuil des liens', h: 'Réglages de h²' },
      variants: { inter: { win: 4, step: 2, lagStep: 2, maxE: 60 } },
      params: [
        {
          k: 'band',
          group: 'b',
          kind: 'select',
          label: 'bande',
          def: 'large',
          options: [
            ['large', 'large bande 1–45 Hz'],
            ['delta', 'delta 0,5–3,4 Hz'],
            ['theta', 'thêta 3,4–7,4 Hz'],
            ['alpha', 'alpha 7,4–12,4 Hz'],
            ['beta', 'bêta 12,4–24 Hz'],
            ['gamma', 'gamma 24–45 Hz'],
            ['bg', 'bêta–gamma 12–45 Hz (comme le cEI)'],
          ],
          help: 'Bande filtrée avant le calcul de h²',
        },
        {
          k: 'thr',
          group: 't',
          kind: 'range',
          label: 'seuil h²',
          def: 0.3,
          min: 0.1,
          max: 0.8,
          step: 0.01,
          digits: 2,
          live: true,
          when: P => P.kind !== 'inter',
          help: 'Seuil de h² des liens (réglable sans recalcul tant que la visionneuse est ouverte). Par défaut : 99ᵉ centile du h² des fenêtres avant le début de crise (au moins 0,3), pour ne garder que les liens plus forts que le fond.',
        },
        {
          k: 'win',
          group: 'h',
          kind: 'number',
          label: 'fenêtre',
          unit: 's',
          def: 3,
          min: 1,
          step: 0.5,
          help: 'Durée de chaque fenêtre de h²',
        },
        {
          k: 'step',
          group: 'h',
          kind: 'number',
          label: 'pas',
          unit: 's',
          def: 1,
          min: 0.25,
          step: 0.5,
          help: 'Décalage entre deux fenêtres',
        },
        {
          k: 'lag',
          group: 'h',
          kind: 'number',
          label: 'délai max',
          unit: 's',
          def: 0.1,
          min: 0,
          step: 0.02,
          help: 'Plus grand délai exploré entre deux voies',
        },
        {
          k: 'lagStep',
          group: 'h',
          kind: 'select',
          label: 'pas des délais',
          def: 1,
          options: [
            [1, '1'],
            [2, '2'],
            [3, '3'],
          ],
          help: 'Délais testés : tous (1) ou grille grossière puis voisins du meilleur (2, plus rapide)',
        },
        {
          k: 'maxE',
          group: 'h',
          kind: 'number',
          label: 'liens affichés ≤',
          name: 'liens affichés au plus',
          def: 80,
          min: 10,
          step: 10,
          help: 'Liens gardés par fenêtre (les plus forts) pour la 3D',
        },
        {
          k: 'adj',
          group: 'h',
          kind: 'check',
          label: 'liens entre dérivations voisines (plot commun)',
          name: 'liens entre voisines',
          def: false,
          help: 'Deux dérivations bipolaires voisines (A1-A2, A2-A3) partagent un plot : leur lien, mécanique et sans délai, masque les autres. Ignoré par défaut (réglable sans recalcul).',
        },
      ],
    },
    fp: {
      v: '1.0.0',
      on: 'ict',
      label: 'Empreinte',
      ref: 'Grinenko et al., Brain 2018',
      level: 'variant',
      levelWhy: 'détection simplifiée des trois traits de l’empreinte',
      groups: { s: 'Seuils', e: 'Réglages de l’empreinte' },
      params: [
        {
          k: 'faThr',
          group: 's',
          kind: 'range',
          label: 'act. rapide ≥',
          name: 'activité rapide, seuil',
          def: 0.6,
          min: 0.3,
          max: 1.5,
          step: 0.05,
          digits: 2,
          live: true,
          help: 'Seuil de l’activité rapide (log10 du rapport à la référence ; 0,6 ≈ × 4)',
        },
        {
          k: 'supThr',
          group: 's',
          kind: 'range',
          label: 'suppression ≤ −',
          name: 'suppression, seuil',
          def: 0.5,
          min: 0.2,
          max: 1.2,
          step: 0.05,
          digits: 2,
          live: true,
          help: 'Seuil de la suppression (log10 ; 0,5 : puissance ≤ 32 % de la référence)',
        },
        {
          k: 'faLo',
          group: 'e',
          kind: 'number',
          label: 'act. rapide dès',
          name: 'activité rapide, dès',
          unit: 'Hz',
          def: 30,
          min: 15,
          max: 80,
          step: 5,
          help: 'Fréquence basse de l’activité rapide',
        },
        {
          k: 'faMinDur',
          group: 'e',
          kind: 'number',
          label: 'durée ≥',
          name: 'activité rapide, durée',
          unit: 's',
          def: 1,
          min: 0.3,
          step: 0.5,
          help: 'Durée minimale d’une composante',
        },
        {
          k: 'supArea',
          group: 'e',
          kind: 'number',
          label: 'aire de suppression ≥',
          name: 'aire de suppression',
          unit: '%',
          scale: 100,
          def: 0.031,
          min: 0.001,
          step: 0.005,
          help: 'Aire minimale de la suppression, rapportée à la carte de 40 s × 199 Hz (3,1 % : moyenne des contacts réséqués dans l’article)',
        },
        {
          k: 'spkZ',
          group: 'e',
          kind: 'number',
          label: 'pointes : z ≥',
          name: 'pointes, z',
          def: 3,
          min: 1,
          step: 0.5,
          help: 'Pointe : z robuste de la médiane sur les fréquences',
        },
        {
          k: 'clear',
          group: 'e',
          kind: 'select',
          label: 'empreinte franche',
          def: 1,
          options: [
            [1, 'complète'],
            [0.83, 'score ≥ 0,83'],
            [0.67, 'score ≥ 0,67'],
          ],
          help: 'Empreinte franche : complète (pointes + activité rapide multibande + suppression) ou score minimal',
        },
        {
          k: 'early',
          group: 'e',
          kind: 'number',
          label: 'précoce si Δ ≤',
          name: 'précoce jusqu’à',
          unit: 's',
          def: 2,
          min: 0,
          step: 0.5,
          help: 'Précoce : début de l’activité rapide au plus tant de secondes après la première activité rapide de toutes les voies',
        },
        {
          k: 'tau',
          group: 'e',
          kind: 'number',
          label: 'τ',
          unit: 's',
          def: 2,
          min: 0.5,
          step: 0.5,
          help: 'Décroissance du poids avec le délai au-delà de la fenêtre précoce : τ / (Δ − précoce + τ)',
        },
        {
          k: 'tw',
          group: 'e',
          kind: 'check',
          label: 'pondérer le score par le délai',
          name: 'pondéré par le délai',
          def: true,
          help: 'Tri, barre sous les voies et jeu d’Analyses : score pondéré par le délai (une empreinte franche précoce l’emporte sur une empreinte franche tardive)',
        },
      ],
    },
    em: {
      v: '1.0.0',
      on: 'ict',
      label: 'EM',
      ref: 'David et al., Brain 2011',
      level: 'variant',
      levelWhy:
        't de Welch par plot contre une ligne de base ; l’article construit des cartes statistiques interpolées',
      groups: { t: 'Test', e: 'Réglages des EM' },
      params: [
        {
          k: 'lat',
          group: 't',
          kind: 'range',
          label: 'latence L',
          unit: 's',
          def: 0,
          min: 0,
          max: 20,
          step: 0.2,
          digits: 1,
          live: true,
          help: 'Latence L : début de la fenêtre testée, après le début de crise',
        },
        {
          k: 'band',
          group: 't',
          kind: 'select',
          label: 'bande',
          def: 'hi',
          options: [
            ['hi', '120–200 Hz'],
            ['lo', '60–100 Hz'],
            ['custom', 'personnalisée'],
          ],
          help: 'Bande de haute fréquence dont la puissance est testée',
        },
        {
          k: 'lo',
          group: 't',
          kind: 'number',
          label: 'de',
          name: 'bande, bas',
          unit: 'Hz',
          def: 120,
          min: 20,
          step: 5,
          when: P => P.band === 'custom',
          help: 'Borne basse de la bande personnalisée',
        },
        {
          k: 'hi',
          group: 't',
          kind: 'number',
          label: 'à',
          name: 'bande, haut',
          unit: 'Hz',
          def: 200,
          min: 30,
          step: 5,
          when: P => P.band === 'custom',
          help: 'Borne haute de la bande personnalisée',
        },
        {
          k: 'p',
          group: 't',
          kind: 'select',
          label: 'seuil p',
          def: 0.05,
          options: [
            [0.05, '0,05'],
            [0.01, '0,01'],
            [0.001, '0,001'],
          ],
          help: 'Seuil de signification du test',
        },
        {
          k: 'corr',
          group: 't',
          kind: 'select',
          label: 'correction',
          def: 'bonf',
          options: [
            ['bonf', 'Bonferroni'],
            ['fdr', 'FDR'],
            ['none', 'sans correction'],
          ],
          help: 'Correction des comparaisons multiples entre voies',
        },
        {
          k: 'dur',
          group: 'e',
          kind: 'number',
          label: 'durée',
          unit: 's',
          def: 3,
          min: 1,
          step: 0.5,
          help: 'Durée de la fenêtre testée',
        },
        {
          k: 'b0',
          group: 'e',
          kind: 'number',
          label: 'référence de',
          name: 'référence, début',
          unit: 's',
          def: -10,
          max: -1,
          step: 1,
          help: 'Début de la référence (s, par rapport au début de crise)',
        },
        {
          k: 'b1',
          group: 'e',
          kind: 'number',
          label: 'à',
          name: 'référence, fin',
          unit: 's',
          def: -1,
          step: 0.5,
          help: 'Fin de la référence (s, par rapport au début de crise)',
        },
        {
          k: 'notch',
          group: 'e',
          kind: 'select',
          label: 'secteur',
          unit: 'Hz',
          def: 50,
          options: [
            [50, '50 Hz'],
            [60, '60 Hz'],
            [0, 'aucun'],
          ],
          help: 'Harmoniques du secteur écartées (± 3 Hz)',
        },
        {
          k: 'fwhm',
          group: 'e',
          kind: 'number',
          label: 'noyau',
          unit: 'mm',
          def: 6,
          min: 2,
          max: 15,
          step: 1,
          help: 'Carte sur l’IRM : largeur à mi-hauteur du noyau gaussien autour de chaque plot',
        },
        {
          k: 'rmax',
          group: 'e',
          kind: 'number',
          label: 'distance ≤',
          name: 'distance au plot',
          unit: 'mm',
          def: 12,
          min: 4,
          max: 25,
          step: 1,
          help: 'Carte sur l’IRM : distance maximale à un plot',
        },
        {
          k: 'early',
          group: 'e',
          kind: 'number',
          label: 'précoce si Δ ≤',
          name: 'précoce jusqu’à',
          unit: 's',
          def: 2,
          min: 0,
          step: 2,
          help: 'Précoce : significative au plus tant de secondes après la voie la plus précoce',
        },
        {
          k: 'tau',
          group: 'e',
          kind: 'number',
          label: 'τ',
          unit: 's',
          def: 2,
          min: 0.5,
          step: 0.5,
          help: 'Décroissance du poids avec le délai : τ / (Δ − précoce + τ)',
        },
        {
          k: 'tw',
          group: 'e',
          kind: 'check',
          label: 't pondéré par le délai',
          name: 'pondéré par le délai',
          def: true,
          help: 'Tri, barre et jeu d’Analyses : t pondéré par le délai (une voie significative tôt l’emporte sur une voie recrutée plus tard)',
        },
      ],
    },
    hfo: {
      v: '1.0.0',
      on: 'inter',
      label: 'Pointes · HFO',
      ref: 'Roehri et al., IEEE TBME 2016 (Delphos)',
      level: 'variant',
      levelWhy: 'réécriture de Delphos ; seuils de forme lus sur une figure (approximatifs)',
      groups: { d: 'Détection', f: 'Forme des évènements', c: 'Pointes avec HFO, onde lente' },
      params: [
        {
          k: 'thr',
          group: 'd',
          kind: 'number',
          label: 'seuil',
          def: 40,
          min: 5,
          step: 1,
          help: 'Seuil sur |Z|² (image normalisée)',
        },
        {
          k: 'fmin',
          group: 'd',
          kind: 'number',
          label: 'f min',
          name: 'fréquence basse',
          unit: 'Hz',
          def: 8,
          min: 2,
          step: 1,
          help: 'Fréquence la plus basse de l’image temps-fréquence',
        },
        {
          k: 'vpo',
          group: 'd',
          kind: 'number',
          label: 'voix / octave',
          def: 12,
          min: 6,
          max: 24,
          step: 1,
          help: 'Résolution en fréquence de l’image temps-fréquence',
        },
        {
          k: 'oscRatio',
          group: 'f',
          kind: 'number',
          label: 'oscillation : durée ≥',
          name: 'oscillation, durée',
          def: 1.38,
          min: 0.5,
          step: 0.01,
          help: 'Oscillation : durée à mi-hauteur ≥ ce rapport × réponse impulsionnelle',
        },
        {
          k: 'oscSpread',
          group: 'f',
          kind: 'number',
          label: 'étalement ≤',
          name: 'oscillation, étalement',
          def: 8.5,
          min: 1,
          step: 0.1,
          help: '… et étalement en fréquence ≤ (voix, pour 12 voix / octave)',
        },
        {
          k: 'spkRatio',
          group: 'f',
          kind: 'number',
          label: 'pointe : durée ≤',
          name: 'pointe, durée',
          def: 1.25,
          min: 0.5,
          step: 0.01,
          help: 'Pointe : durée à mi-hauteur ≤ ce rapport × réponse impulsionnelle',
        },
        {
          k: 'spkSpread',
          group: 'f',
          kind: 'number',
          label: 'étalement ≥',
          name: 'pointe, étalement',
          def: 10.2,
          min: 1,
          step: 0.1,
          help: '… et étalement en fréquence ≥ (voix)',
        },
        {
          k: 'cooc',
          group: 'c',
          kind: 'number',
          label: 'pointe avec HFO : ±',
          name: 'pointe avec HFO, écart',
          unit: 'ms',
          scale: 1000,
          def: 0.1,
          min: 0.01,
          step: 0.01,
          help: 'Pointe « avec HFO » : centre du ripple ou du FR à moins de cette durée du maximum de la pointe',
        },
        {
          k: 'coupling',
          group: 'c',
          kind: 'check',
          label: 'couplage à l’onde lente',
          def: true,
          help: 'Phase de l’onde lente à laquelle surviennent les évènements',
        },
        {
          k: 'slowLo',
          group: 'c',
          kind: 'number',
          label: 'onde lente de',
          name: 'onde lente, bas',
          unit: 'Hz',
          def: 0.5,
          min: 0.05,
          step: 0.1,
          help: 'Borne basse de la bande de l’onde lente',
        },
        {
          k: 'slowHi',
          group: 'c',
          kind: 'number',
          label: 'à',
          name: 'onde lente, haut',
          unit: 'Hz',
          def: 2,
          min: 0.05,
          step: 0.1,
          help: 'Borne haute de la bande de l’onde lente',
        },
      ],
    },
    // lot 4 (fin) : les réglages du panneau des sources sont décrits ici comme ceux des autres méthodes. La variante « scalp »
    // porte les valeurs de départ d'un EEG de scalp. Le détecteur se choisit dans le panneau (liste selon la nature du tracé
    // et les poids présents) ; il est décrit ici pour la ligne de source et les calculs gardés.
    esp: {
      v: '1.0.0',
      on: 'inter',
      label: 'Pointes → source',
      ref: 'sLORETA, dipôle équivalent',
      needs: 'ref',
      level: 'reimpl',
      levelWhy: 'sLORETA et dipôle réécrits et testés ; pas de comparaison avec un logiciel de référence',
      groups: { det: 'Détecteur', d: 'Détection et groupes', b: 'Bande des topographies' },
      variants: { scalp: { det: 'spikenet', f2: 35 } },
      params: [
        {
          k: 'det',
          group: 'det',
          kind: 'select',
          label: 'détecteur',
          def: 'janca',
          options: [
            ['spikenet', 'SpikeNet (scalp)'],
            ['spikenet2', 'SpikeNet2 (scalp)'],
            ['janca', 'Janča 2015'],
            ['morph', 'morphologique'],
          ],
          help: 'SpikeNet (scalp) : réseau entraîné sur des pointes annotées par des experts, sortie calibrée ; Janča 2015 (intracrânien) : seuil adaptatif sur l’enveloppe 10–60 Hz ; morphologique : amplitude, deux demi-ondes, acuité',
        },
        {
          k: 'thr',
          group: 'd',
          kind: 'number',
          label: 'seuil p ≥',
          name: 'seuil de probabilité',
          def: 0.5,
          min: 0.2,
          max: 0.95,
          step: 0.05,
          when: P => /^spikenet/.test(P.det),
          help: 'Probabilité calibrée : proportion d’experts qui jugeraient la fenêtre comme une pointe (0,5 = la majorité)',
        },
        {
          k: 'fine',
          group: 'd',
          kind: 'check',
          label: 'fin',
          name: 'pas fin',
          def: false,
          when: P => /^spikenet/.test(P.det),
          help: 'Une fenêtre deux fois plus souvent : un peu plus de pointes retrouvées, calcul deux fois plus long',
        },
        {
          k: 'k',
          group: 'd',
          kind: 'number',
          label: 'seuil',
          name: 'seuil d’amplitude',
          unit: 'σ',
          def: 5,
          min: 3,
          step: 0.5,
          when: P => P.det === 'morph',
          help: 'Seuil d’amplitude : multiple de l’écart absolu médian local',
        },
        {
          k: 'k1',
          group: 'd',
          kind: 'number',
          label: 'k1',
          name: 'seuil k1',
          def: 3.65,
          min: 1.5,
          max: 10,
          step: 0.05,
          when: P => P.det === 'janca',
          help: 'Seuil k1 × (mode + médiane) de l’enveloppe (3,65 : valeur publiée)',
        },
        {
          k: 'corr',
          group: 'd',
          kind: 'number',
          label: 'groupes r ≥',
          name: 'corrélation des groupes',
          def: 0.85,
          min: 0.5,
          max: 0.99,
          step: 0.05,
          help: 'Corrélation minimale des topographies d’un même groupe',
        },
        {
          k: 'f1',
          group: 'b',
          kind: 'number',
          label: 'de',
          name: 'bande, bas',
          unit: 'Hz',
          def: 1,
          min: 0.1,
          step: 0.5,
          help: 'Borne basse de la bande des topographies et des groupes',
        },
        {
          k: 'f2',
          group: 'b',
          kind: 'number',
          label: 'à',
          name: 'bande, haut',
          unit: 'Hz',
          def: 45,
          min: 1,
          step: 0.5,
          help: 'Borne haute de la bande des topographies et des groupes',
        },
      ],
    },
    esz: {
      v: '1.0.0',
      on: 'ict',
      label: 'Début de crise → source',
      ref: 'sLORETA, dipôle équivalent',
      needs: 'ref',
      level: 'reimpl',
      levelWhy: 'sLORETA et dipôle réécrits et testés ; pas de comparaison avec un logiciel de référence',
      groups: { w: 'Fenêtre et bande' },
      variants: { scalp: { len: 3 } },
      params: SRC_PARAMS,
    },
    src: {
      v: '1.0.0',
      label: 'Source SEEG',
      ref: 'triangulation des plots',
      needs: 'ref',
      level: 'variant',
      levelWhy: 'triangulation propre à EpiScope',
      groups: { w: 'Fenêtre et bande' },
      params: SRC_PARAMS,
    },
    slp: {
      v: '1.0.0',
      on: 'inter',
      label: 'Sommeil',
      ref: 'YASA, Vallat & Walker, eLife 2021',
      level: 'reimpl',
      levelWhy: 'portage de YASA',
    },
    max: {
      v: '1.0.0',
      label: 'Maximum sur les crises',
      ref: 'EImax, cEImax, PEImax',
      level: 'variant',
      levelWhy: 'agrégation propre à EpiScope',
    },
    import: { v: '1.0.0', label: 'Jeu importé', ref: 'fichier ou saisie' },
    semio: {
      v: '1.0.0',
      label: 'Modèle sémiologique',
      ref: 'model.js',
      level: 'variant',
      levelWhy: 'modèle propre à EpiScope',
    },
  };
  /** ligne v4 (lot 4d) — nom et unité des réglages d'un calcul, pour les montrer autrement que par leur clé ; une clé absente
   *  de la table est montrée telle quelle */
  const PARAMS = {
    nu: ['biais ν', ''],
    lambda: ['seuil λ', ''],
    tau: ['τ', 's'],
    H: ['H', 's'],
    win: ['fenêtre', 's'],
    step: ['pas', 's'],
    line: ['secteur', 'Hz'],
    base: ['ligne de base', 's'],
    start: ['début', 's'],
    end: ['fin', 's'],
    szEnd: ['fin de crise', 's'],
    auto: ['seuil automatique', ''],
    band: ['bande', 'Hz'],
    lat: ['latence L', 's'],
    fmin: ['fréquence basse', 'Hz'],
    fmax: ['fréquence haute', 'Hz'],
    thr: ['seuil', ''],
    method: ['mesure', ''],
    runs: ['crises', ''],
    file: ['fichier', ''],
    column: ['colonne', ''],
    montage: ['montage', ''],
    lo: ['bande, bas', 'Hz'],
    hi: ['bande, haut', 'Hz'],
    D: ['dimension D', ''],
    tauMode: ['choix de τ', ''],
    tauEff: ['τ retenu', ''],
    fs: ['échantillonnage', 'Hz'],
    pre: ['avant le début', 's'],
    post: ['après le début', 's'],
    dur: ['durée', 's'],
    gm: ['substance grise connue', ''],
    artRms: ['rejet d’artéfact, amplitude', ''],
    artLf: ['rejet d’artéfact, basses fréquences', ''],
    tCrit: ['t critique', ''],
  };
  /** ligne v4 (lot 4g) — les réglages d'une méthode sont décrits UNE fois, dans sa fiche du registre (`params`) :
   *    { k, group, kind: 'range' | 'number' | 'select' | 'check', label (dans le formulaire), name (dans une phrase ; à défaut label),
   *      unit, def, min, max, step, digits, options: [[valeur, libellé]], live (aperçu en direct, sans relancer l'étape lourde), help }
   *  et `groups: { clé: titre }` dans l'ordre d'affichage. Le formulaire (method_form.js), la ligne de source, le CSV et les
   *  calculs gardés lisent cette fiche. spec(m) → liste ; defaults(m) → { k: def } ; clean(m, P) borne P en place et rend les clés
   *  corrigées ; groupsOf(m) → [[clé, titre, réglages]]. */
  const spec = m => (METHODS[methodOf(m)] || {}).params || [];
  const defaults = (m, g, variant) => {
    const o = {},
      V = variant ? ((METHODS[methodOf(m)] || {}).variants || {})[variant] || {} : {};
    for (const p of spec(m)) if (g == null || p.group === g) o[p.k] = p.k in V ? V[p.k] : p.def;
    return o;
  };
  function clean(m, P) {
    const fixed = [];
    if (!P) return fixed;
    for (const p of spec(m)) {
      let v = P[p.k];
      const v0 = v;
      if (v == null || (p.kind !== 'check' && typeof v === 'number' && !isFinite(v))) v = p.def;
      else if (p.kind === 'check') v = !!v;
      else if (p.kind === 'select') {
        if (!(p.options || []).some(o => (Array.isArray(o) ? o[0] : o) === v)) v = p.def;
      } else {
        v = +v;
        if (!isFinite(v)) v = p.def;
        if (p.min != null && v < p.min) v = p.min;
        if (p.max != null && v > p.max) v = p.max;
      }
      if (v !== v0) {
        P[p.k] = v;
        fixed.push(p.k);
      }
    }
    return fixed;
  }
  function groupsOf(m) {
    const M = METHODS[methodOf(m)] || {},
      G = M.groups || {},
      L = spec(m),
      keys = Object.keys(G).concat([...new Set(L.map(p => p.group || ''))].filter(g => !(g in G)));
    return keys
      .map(g => [g, G[g] || (g ? g : 'Réglages'), L.filter(p => (p.group || '') === g)])
      .filter(x => x[2].length);
  }
  /** ligne v4 (lot 4g) — une méthode nouvelle s'inscrit ici, depuis son propre module :
   *    SV.Prov.register('rms', { v: '1.0.0', label, ref, on: 'ict' | 'inter', needs, level: 'variant', levelWhy, title,
   *      window: 'seizure' | 'page' | 'all', unit, cmap, groups, params: [...], compute(ctx) → { rows: [{ name, value }], note } })
   *  Avec `compute`, le panneau commun de la visionneuse (method_panel.js) suffit : onglet, formulaire, « Calculer », tableau,
   *  enregistrement comme calcul gardé. Une méthode déjà inscrite n'est pas remplacée (sa version fait foi). */
  const EXTRA = [];
  function register(id, def) {
    id = String(id || '');
    if (!/^[a-z][a-z0-9]{1,11}$/.test(id))
      throw new Error('méthode : identifiant attendu en minuscules, 2 à 12 caractères — ' + id);
    if (METHODS[id]) return METHODS[id];
    if (!def || !def.label || !def.v) throw new Error('méthode ' + id + ' : label et version (v) attendus');
    const keys = new Set();
    for (const p of def.params || []) {
      if (!p || !p.k || keys.has(p.k)) throw new Error('méthode ' + id + ' : réglage sans clé ou en double');
      keys.add(p.k);
      if (!['range', 'number', 'select', 'check'].includes(p.kind))
        throw new Error('méthode ' + id + ' : sorte de réglage inconnue — ' + p.kind);
      if (p.def === undefined) throw new Error('méthode ' + id + ' : valeur par défaut manquante — ' + p.k);
    }
    METHODS[id] = Object.assign({ level: 'variant', levelWhy: 'méthode ajoutée, sans test de comparaison' }, def);
    EXTRA.push(id);
    return METHODS[id];
  }
  /** méthodes inscrites qui se calculent par le panneau commun */
  const extra = () => EXTRA.filter(id => typeof METHODS[id].compute === 'function');
  /** réglages d'un résultat, en clair : « seuil λ 8 · τ 1 s · bande 60–90 Hz » — noms et unités de la fiche de la méthode d'abord */
  function paramText(r) {
    const own = {},
      sc = {};
    for (const q of spec(r && r.method)) {
      own[q.k] = [q.name || q.label, q.unit || ''];
      if (q.scale) sc[q.k] = q.scale;
    }
    const p = r && r.params;
    if (!p || typeof p !== 'object') return '';
    const f = v =>
      typeof v === 'number'
        ? String(Math.round(v * 1000) / 1000).replace('.', ',')
        : v === true
          ? 'oui'
          : v === false
            ? 'non'
            : String(v);
    return Object.entries(p)
      .filter(
        ([, v]) =>
          v != null &&
          (typeof v !== 'object' || (Array.isArray(v) && v.length <= 4 && v.every(x => typeof x !== 'object')))
      )
      .map(([k, v]) => {
        const L = own[k] || PARAMS[k] || [k, ''];
        if (sc[k] && typeof v === 'number') v = Math.round(v * sc[k] * 1e6) / 1e6;
        return `${L[0]} ${Array.isArray(v) ? v.map(f).join('–') : f(v)}${L[1] && v !== true && v !== false ? ' ' + L[1] : ''}`;
      })
      .join(' · ');
  }
  /** ligne v4 — texte d'une méthode tiré de sa fiche : « EI (Bartolomei, Chauvel, Wendling, Brain 2008) » */
  const methodTitle = id => {
    const M = METHODS[String(id || '').split(':')[0]] || {};
    return (M.label || String(id || '')) + (M.ref ? ' (' + M.ref + ')' : '');
  };
  const fr = v =>
    typeof v === 'number' && isFinite(v)
      ? String(Math.round(v * 1000) / 1000).replace('.', ',')
      : v == null
        ? ''
        : String(v);
  /** réglages d'un calcul qui appartiennent à la fiche (le reste — fenêtre, marques — se dit à part).
   *  o.brief : les réglages principaux (`live`) toujours, les autres seulement s'ils s'écartent de leur valeur par défaut */
  function ownParams(id, params, o) {
    const out = {};
    for (const q of spec(id)) {
      const v = params && params[q.k];
      if (v == null) continue;
      if (o && o.brief && !q.live && v === q.def) continue;
      out[q.k] = v;
    }
    return out;
  }
  /** ligne de source d'un jeu d'analyses : méthode et référence de la fiche, montage (libellé donné par l'appelant), réglages, fenêtre */
  function sourceText(id, o) {
    o = o || {};
    const k = String(id || '').split(':')[0],
      t = paramText({ method: k, params: ownParams(k, o.params, { brief: o.brief !== false }) }),
      w = o.window;
    return [
      methodTitle(k),
      o.montage,
      t,
      w && w.start != null && w.end != null
        ? `fenêtre ${fr(Math.round(w.start * 10) / 10)}–${fr(Math.round(w.end * 10) / 10)} s`
        : '',
      o.more,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  /** deux premières lignes d'un CSV de résultat : méthode et tracé, puis montage, fenêtre, tous les réglages de la fiche, compléments */
  function csvHead(id, o) {
    o = o || {};
    const k = String(id || '').split(':')[0],
      t = paramText({ method: k, params: ownParams(k, o.params) }),
      w = o.window;
    return [
      `# EpiScope — ${methodTitle(k)}${o.title ? ' — ' + o.title : ''}`,
      '# ' +
        [
          o.montage ? 'montage ' + o.montage : '',
          w && w.start != null && w.end != null ? `fenêtre ${fr(w.start)}–${fr(w.end)} s` : '',
        ]
          .concat((o.more || []).filter(Boolean), t ? [t.split(' · ').join('; ')] : [])
          .filter(Boolean)
          .join('; '),
    ];
  }
  /** clé de méthode d'un jeu d'Analyses (q.method : 'ei', 'cei', 'hfo:taux…', 'pei'…) */
  const methodOf = m => {
    const k = String(m || '').split(':')[0];
    return METHODS[k] ? k : k ? k : 'import';
  };
  /** ligne v4 — ce qu'une méthode exige du tracé. needs: 'ref' : il lui faut le potentiel de chaque plot (ou électrode) contre une
   *  référence commune, pour en tirer sa propre référence ; elle ne se calcule pas sur un tracé enregistré en bipolaire, dont
   *  rien ne permet de retrouver ces potentiels. Les autres méthodes se calculent sur les voies du montage affiché.
   *  readingCheck(méthode, 'ref' | 'bip') → { ok, why } */
  const needsOf = m => (METHODS[methodOf(m)] || {}).needs || 'any';
  const readingCheck = (m, recorded) =>
    needsOf(m) === 'ref' && recorded === 'bip'
      ? {
          ok: false,
          why: `${(METHODS[methodOf(m)] || {}).label || m} : calcul impossible sur ce tracé. Il a été enregistré en bipolaire, et cette méthode demande les plots en référence commune ; aucun montage ne permet de les retrouver.`,
        }
      : { ok: true, why: '' };
  const versionOf = m => (METHODS[methodOf(m)] || { v: '0.0.0' }).v;
  const app = () => {
    const B = (typeof window !== 'undefined' && window.EPISCOPE_BRAND) || SV.BRAND || {};
    return { version: B.version || '0.0.0', build: B.build || '' };
  };
  const cmpV = (a, b) => {
    const p = v =>
      String(v || '0')
        .split('-')[0]
        .split('.')
        .map(n => +n || 0);
    const x = p(a),
      y = p(b);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  };

  // ---------------------------------------------------------------- empreintes
  /** FNV-1a 64 bits (deux moitiés de 32) d'un texte → 16 hexadécimaux ; pour les petites entrées (réglages, correspondances) */
  function fnv(str) {
    let h1 = 0x811c9dc5,
      h2 = 0x050c5d1f;
    str = String(str);
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= c + i;
      h2 = Math.imul(h2, 0x01000193) >>> 0;
    }
    return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
  }
  /** JSON canonique (clés triées) pour qu'un même contenu donne la même empreinte */
  function canon(x) {
    if (x == null || typeof x !== 'object') return JSON.stringify(x === undefined ? null : x);
    if (Array.isArray(x)) return '[' + x.map(canon).join(',') + ']';
    return (
      '{' +
      Object.keys(x)
        .sort()
        .filter(k => x[k] !== undefined)
        .map(k => JSON.stringify(k) + ':' + canon(x[k]))
        .join(',') +
      '}'
    );
  }
  const hashJSON = x => fnv(canon(x));
  /** SHA-256 d'octets (Uint8Array, ArrayBuffer ou Blob) → hexadécimal ; null si l'API manque */
  async function sha256(data) {
    const C = typeof crypto !== 'undefined' && crypto.subtle ? crypto : null;
    if (!C) return null;
    const buf =
      data instanceof ArrayBuffer
        ? data
        : data && typeof data.arrayBuffer === 'function'
          ? await data.arrayBuffer()
          : data.buffer
            ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
            : data;
    const h = new Uint8Array(await C.subtle.digest('SHA-256', buf));
    let s = '';
    for (const b of h) s += b.toString(16).padStart(2, '0');
    return s;
  }

  // ---------------------------------------------------------------- enregistrements
  const uid = () => 'res' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const clone = o => (o == null ? o : JSON.parse(JSON.stringify(o)));
  /** nouvel enregistrement de résultat (immuable une fois rangé par store.addResult) */
  function make(o) {
    const method = methodOf(o.method);
    return {
      id: uid(),
      method,
      sub: o.method && String(o.method).includes(':') ? String(o.method).split(':').slice(1).join(':') : undefined,
      methodVersion: versionOf(method),
      app: app(),
      created: new Date().toISOString(),
      by: o.by || '',
      scope: Object.assign({ explorationId: null, recordingId: null, seizureId: null, slot: null }, o.scope || {}),
      inputs: clone(o.inputs || []),
      params: clone(o.params == null ? null : o.params),
      outputs: {
        values: clone((o.outputs && o.outputs.values) || {}),
        summary: clone((o.outputs && o.outputs.summary) || null),
      },
      status: 'current',
      supersedes: null,
      label: o.label || '',
      note: o.note || '',
    };
  }
  /** jeu d'Analyses enregistré avant la v1.1 : résultat « antérieur », sans réglages ni empreintes connus */
  function legacy(q, ex) {
    const r = make({
      method: q.method || (q.source ? 'import' : 'import'),
      scope: {
        explorationId: ex && ex.id,
        recordingId: q.ieeg || null,
        seizureId: q.seizureId || null,
        slot: q.method || null,
      },
      outputs: { values: q.values || {} },
      label: q.name,
      note: q.source || '',
    });
    r.legacy = true;
    r.app = { version: '< 1.1.0', build: '' };
    r.methodVersion = 'antérieure';
    r.created = null;
    return r;
  }
  /** clé du « même calcul » : méthode (et sous-mesure), tracé, crise, emplacement */
  const keyOf = r =>
    [r.method, r.sub || '', r.scope.recordingId || '', r.scope.seizureId || '', r.scope.slot || ''].join('|');
  /** entrée d'un type donné */
  const inputOf = (r, type) => ((r && r.inputs) || []).find(i => i.type === type) || null;

  /** état d'un résultat face à l'état actuel : current, old-method (version de méthode dépassée), stale (entrée changée),
   *  legacy (antérieur à la v1.1) ; cur = { recording: { sha256 }, window: { t0, t1 }, params, montage, elecMap } (champs facultatifs) */
  function status(r, cur) {
    if (!r) return { state: 'none', reasons: [] };
    if (r.legacy)
      return {
        state: 'legacy',
        reasons: ['calculé avant la version 1.1 : méthode, réglages et tracé non enregistrés'],
      };
    const reasons = [];
    cur = cur || {};
    const rec = inputOf(r, 'recording');
    if (rec && rec.sha256 && cur.recording && cur.recording.sha256 && rec.sha256 !== cur.recording.sha256)
      reasons.push('le fichier du tracé a changé');
    const w = inputOf(r, 'window');
    if (
      w &&
      cur.window &&
      (Math.abs((w.t0 || 0) - (cur.window.t0 || 0)) > 1e-3 || Math.abs((w.t1 || 0) - (cur.window.t1 || 0)) > 1e-3)
    )
      reasons.push('la fenêtre d’analyse ou les marques ont changé');
    const m = inputOf(r, 'montage');
    if (m && cur.montage && m.kind !== cur.montage.kind) reasons.push('le montage a changé');
    const em = inputOf(r, 'elecMap');
    if (em && cur.elecMap && em.hash !== cur.elecMap.hash)
      reasons.push('la correspondance voies → électrodes a changé');
    if (cur.params && r.params && hashJSON(r.params) !== hashJSON(cur.params)) reasons.push('les réglages ont changé');
    if (reasons.length) return { state: 'stale', reasons };
    if (cmpV(r.methodVersion, versionOf(r.method)) < 0)
      return {
        state: 'old-method',
        reasons: [
          `${(METHODS[r.method] || {}).label || r.method} ${r.methodVersion} — version actuelle ${versionOf(r.method)}`,
        ],
      };
    return { state: 'current', reasons: [] };
  }
  const p2 = n => (n < 10 ? '0' : '') + n;
  const day = iso => {
    const d = iso ? new Date(iso) : null;
    return d && !isNaN(d) ? `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()}` : '';
  };
  /** libellé court : « EI 1.0.0 · 21/11/2026 · EpiScope 1.1.0 · LG » */
  function chip(r) {
    if (!r) return '';
    const M = METHODS[r.method] || { label: r.method };
    if (r.legacy) return `${M.label} · antérieur à la version 1.1`;
    return [`${M.label} ${r.methodVersion}`, day(r.created), `EpiScope ${r.app && r.app.version}`, r.by]
      .filter(Boolean)
      .join(' · ');
  }
  /** ligne v4 (dessins de l'auteur, 10 décembre) — méthodes proposées dans l'onglet « Quantifications » d'une crise, utiles
   *  en période critique : EEG de scalp → source du début de crise ; SEEG → EI, cEI, PEI, h², empreinte, EM, source SEEG,
   *  puis les méthodes inscrites qui ne sont pas intercritiques. */
  function crisisMethods(nature) {
    if (nature === 'scalp') return ['esz'];
    const L = ['ei', 'cei', 'pei', 'h2', 'fp', 'em', 'src'].filter(id => METHODS[id]);
    for (const id of extra()) if (METHODS[id].on !== 'inter' && !L.includes(id)) L.push(id);
    return L;
  }
  SV.Prov = {
    PARAMS,
    crisisMethods,
    paramText,
    methodTitle,
    sourceText,
    csvHead,
    spec,
    defaults,
    clean,
    groupsOf,
    register,
    extra,
    needsOf,
    readingCheck,
    METHODS,
    methodOf,
    versionOf,
    cmpV,
    fnv,
    canon,
    hashJSON,
    sha256,
    make,
    legacy,
    keyOf,
    inputOf,
    status,
    chip,
    day,
  };
});
