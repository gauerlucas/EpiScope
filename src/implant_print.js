/* EpiScope — implant_print.js (v3.6.0) : page A4 du schéma d'implantation 2D, à imprimer et distribuer aux collègues.
 *
 * Une page par hémisphère implanté (paysage) : titre « Implantation GAUCHE / DROITE », cadre Patient et date de la RCP,
 * tableau électrode / distance programmée / distance réelle / plots (17 lignes au moins, sur toute la hauteur, à compléter à
 * la main), puis les dessins de la planche de l'équipe (implant2dHtml, o.print) : face latérale en grand (trajectoires, points
 * d'entrée, amygdale et hippocampe), insula en haut à droite, face mésiale en bas, face inférieure en bas à droite.
 * Distances : longueur intracérébrale (entrée → plot le plus profond) du schéma prévu et de l'électrode localisée sur le
 * scanner ; vides si l'information manque. Impression par un cadre caché (pas de nouvel onglet, pas de fichier).
 * Appelé depuis la diapositive d'implantation (schéma 2D), le rapport SEEG et la planification.                       */
(function (SV) {
  'use strict';
  const S = SV.Store,
    esc = SV.U.esc;
  const fmtDate = s => {
    if (!s) return '';
    const d = new Date(String(s).length <= 10 ? s + 'T12:00:00' : s);
    return isNaN(d) ? String(s) : d.toLocaleDateString(SV.LOC);
  };
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const len = e =>
    e && e.entry && e.contacts && e.contacts.length
      ? D(e.entry, e.contacts.reduce((m, c) => (!m || (+c.k || 0) < (+m.k || 0) ? c : m), null).xyz)
      : e && e.length
        ? e.length
        : null;

  const M = {
    /** électrodes à imprimer : o.els (déjà construites, ex. planification) ou celles d'une exploration ; lignes du tableau */
    implantPrintData(ex, o) {
      o = o || {};
      let els = o.els || null,
        plan = o.plan || null;
      if (!els && ex)
        els = ex.electrodes
          .map(sp => {
            try {
              return this.buildElectrodeFor(sp);
            } catch (e) {
              return null;
            }
          })
          .filter(Boolean);
      if (!plan && ex && this.seegPlanSpecs)
        plan = this.seegPlanSpecs(ex)
          .map(sp => {
            try {
              return this.buildElectrodeFor(sp, undefined, 'plan');
            } catch (e) {
              return null;
            }
          })
          .filter(Boolean);
      const byName = new Map((plan || []).map(e => [e.name, e]));
      const rows = (els || [])
        .map(e => {
          const sp = ex ? ex.electrodes.find(x => x.id === e.id || x.name === e.name) : null,
            pe = byName.get(e.name);
          const real = !!(sp && sp.real && sp.real.contacts && sp.real.contacts.length);
          return {
            name: e.name,
            hemi: e.hemi,
            plan: o.planOnly ? len(e) : pe ? len(pe) : !real ? len(e) : null,
            real: real ? len(e) : null,
            n: real ? sp.real.n || sp.real.contacts.length : e.nContacts || (e.contacts || []).length,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
      return { els: els || [], rows };
    },
    /** date de la RCP qui a décidé de l'exploration (décision liée), sinon vide */
    implantPrintMeeting(ex) {
      const d = this.dossier;
      if (!d || !ex) return '';
      const dec = (d.decisions || []).find(x => x.createdExplorationId === ex.id),
        m = dec && S.byId(d.meetings || [], dec.meetingId);
      return m ? m.date : dec ? dec.date : '';
    },
    /** HTML des pages (une par hémisphère) */
    implantPrintHtml(ex, o) {
      o = o || {};
      const d = this.dossier,
        Dt = this.implantPrintData(ex, o),
        rcp = o.rcp != null ? o.rcp : this.implantPrintMeeting(ex);
      const who = d ? this.dname(d) : '',
        title = o.title || (ex ? ex.label : '');
      const pages = ['L', 'R']
        .map(side => {
          const schema = this.implant2dHtml(Dt.els, side, { print: true });
          if (!schema) return '';
          const R = Dt.rows.filter(r => r.hemi === side),
            mm = v => (v == null ? '' : Math.round(v) + ' mm');
          // tableau sur toute la hauteur de la colonne : 17 lignes (planche de l'équipe), davantage s'il y a plus d'électrodes
          const nr = R.length,
            rh = Math.min(7.3, 128 / Math.max(1, nr)).toFixed(2); // une ligne par électrode, sans lignes vides
          const tr = (
            R.map(
              r =>
                `<tr><td><b>${esc(r.name)}</b></td><td>${mm(r.plan)}</td><td>${mm(r.real)}</td><td>${r.n || ''}</td></tr>`
            ).join('') + ''
          ).replace(/<tr>/g, `<tr style="height:${rh}mm">`);
          return `<section class="ip-page">
          <div class="ip-left"><h1>Implantation ${side === 'L' ? 'GAUCHE' : 'DROITE'}</h1>
            <div class="ip-box"><div><span>Patient :</span> ${esc(who)}</div><div><span>RCP du :</span> ${esc(fmtDate(rcp))}</div>${title ? `<div><span>Exploration :</span> ${esc(title)}</div>` : ''}</div>
            <table class="ip-tab"><thead><tr><th>Électrode</th><th>Distance programmée</th><th>Distance réelle</th><th>Plots</th></tr></thead><tbody>${tr}</tbody></table>
            <div class="ip-foot">EpiScope · imprimé le ${esc(new Date().toLocaleDateString(SV.LOC))} · distances : entrée → plot le plus profond</div></div>
          <div class="ip-right">${schema}</div></section>`;
        })
        .filter(Boolean);
      return pages.join('');
    },
    /** imprime les pages par un cadre caché (styles de l'application recopiés, mode clair forcé) */
    implantPrint(ex, o) {
      const body = this.implantPrintHtml(ex, o);
      if (!body) {
        this.toast('Pas d’électrode construite à imprimer', 3000);
        return;
      }
      const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
      const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Schéma d’implantation</title><style>${css}</style><style>
        :root { color-scheme: light; } html, body { background: #fff !important; color: #111 !important; margin: 0; display: block !important; height: auto !important; min-height: 0 !important; overflow: visible !important; }
        @page { size: A4 landscape; margin: 8mm; }
        .ip-page { display: grid; grid-template-columns: 70mm 1fr; gap: 5mm; height: 192mm; flex: none; page-break-after: always; break-after: page; font: 11pt/1.3 Arial, sans-serif; overflow: hidden; }
        .ip-page:last-child { page-break-after: auto; break-after: auto; }
        .ip-left { display: flex; flex-direction: column; min-height: 0; }
        .ip-left h1 { font-size: 17pt; margin: 0 0 3mm; text-align: center; white-space: nowrap; } .ip-box { border: 1px solid #222; padding: 3mm; margin-bottom: 2.5mm; min-height: 24mm; }
        .ip-box div { margin: 1mm 0 2.5mm; } .ip-box span { font-weight: 700; }
        .ip-tab { width: 100%; border-collapse: collapse; font-size: 9.5pt; table-layout: fixed; } .ip-tab th, .ip-tab td { border: 1px solid #222; padding: 0 1.2mm; text-align: center; }
        .ip-tab th { font-size: 8.5pt; background: #f1f1f1; padding: 1mm; } .ip-tab td:first-child { text-align: left; } .ip-tab th:first-child { width: 22%; } .ip-tab th:last-child { width: 15%; }
        .ip-foot { font-size: 7pt; color: #777; margin-top: auto; padding-top: 1mm; }
        .ip-right { min-height: 0; } .ip-right .i2d-hemi { margin: 0; height: 100%; }
        .ip-right .ipg { display: grid; grid-template-columns: 1fr 0.55fr; grid-template-rows: 1fr 1fr; gap: 2mm 4mm; height: 100%; }
        .ip-right .ipg > div { min-height: 0; display: flex; } .ip-right .ipg .i2d { margin: 0; flex: 1; display: flex; min-height: 0; }
        .ip-right .ipg svg { width: 100%; height: 100%; max-height: 94mm; }
        .ip-right .ipg-ins { align-items: center; } .ip-right .ipg-ins svg { max-height: 92mm; }
        .ip-right .i2d .i2d-sul { stroke-width: 2.4; stroke: #222; } .ip-right .i2d .i2d-out { stroke-width: 3.4; } .ip-right .i2d-hemi.sL .i2d { --ie: #8e1b1b; } .ip-right .i2d-hemi.sR .i2d { --ie: #173f8c; }
       
      </style></head><body>${body}</body></html>`;
      const fr = document.createElement('iframe');
      fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
      document.body.appendChild(fr);
      fr.onload = () => {
        setTimeout(() => {
          try {
            fr.contentWindow.focus();
            fr.contentWindow.print();
          } catch (e) {
            console.warn(e);
          }
          setTimeout(() => fr.remove(), 60000);
        }, 250);
      };
      fr.srcdoc = html;
      return html;
    },
  };
  Object.assign(SV.app, M);
})((window.SV = window.SV || {}));
