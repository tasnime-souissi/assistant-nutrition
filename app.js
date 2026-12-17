"use strict";

/* =========================================================
   Données et sauvegarde (tout reste sur le téléphone)
   ========================================================= */
const CLE_STOCKAGE = "assistant-nutrition-v1";

const MOMENTS = [
  { id: "petitdej", nom: "Petit-déjeuner" },
  { id: "colmatin", nom: "Collation du matin" },
  { id: "dejeuner", nom: "Déjeuner" },
  { id: "colaprem", nom: "Goûter" },
  { id: "diner", nom: "Dîner" },
  { id: "colsoir", nom: "Collation du soir" },
];

function etatParDefaut() {
  return {
    configure: false,
    profil: {
      prenom: "Tasnim", sexe: "F", age: 23, taille: 175, poidsDepart: 50, poidsCible: 70,
      activite: 1.375, surplus: 450, cibleManuelle: null, eauObjectif: 8,
    },
    journal: {},          // { "AAAA-MM-JJ": { repas: [...], eau: 0 } }
    pesees: [],           // [{ date, kg }]
    rappels: [
      { id: "r1", heure: "08:00", label: "Petit-déjeuner", actif: true },
      { id: "r2", heure: "10:30", label: "Collation du matin", actif: true },
      { id: "r3", heure: "13:00", label: "Déjeuner", actif: true },
      { id: "r4", heure: "16:30", label: "Goûter", actif: true },
      { id: "r5", heure: "20:00", label: "Dîner", actif: true },
      { id: "r6", heure: "22:00", label: "Collation du soir", actif: true },
    ],
    eau: { actif: true, debut: "09:00", fin: "21:00", intervalle: 2 },
    gemini: { cle: "", modeles: [], modele: "" },
    notifsEnvoyees: {},   // { "AAAA-MM-JJ": ["r1", ...] }
  };
}

function charger() {
  try {
    const brut = localStorage.getItem(CLE_STOCKAGE);
    if (!brut) return etatParDefaut();
    const d = JSON.parse(brut);
    const base = etatParDefaut();
    return {
      ...base, ...d,
      profil: { ...base.profil, ...(d.profil || {}) },
      eau: { ...base.eau, ...(d.eau || {}) },
      gemini: { ...base.gemini, ...(d.gemini || {}) },
    };
  } catch (e) {
    return etatParDefaut();
  }
}
let S = charger();
function sauver() { localStorage.setItem(CLE_STOCKAGE, JSON.stringify(S)); }

/* =========================================================
   Outils
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const arr = (n, p = 0) => { const f = 10 ** p; return Math.round(n * f) / f; };
const nf = (n) => Math.round(n).toLocaleString("fr-FR");
const dec = (n, p = 1) => arr(n, p).toLocaleString("fr-FR");
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function cleJour(d = new Date()) {
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function dateDeCle(k) { const [a, m, j] = k.split("-").map(Number); return new Date(a, m - 1, j); }
function decalerJour(k, n) { const d = dateDeCle(k); d.setDate(d.getDate() + n); return cleJour(d); }
function heureMaintenant() { const d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); }
function minutes(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }
function jourLisible(k) {
  const auj = cleJour();
  if (k === auj) return "Aujourd'hui";
  if (k === decalerJour(auj, -1)) return "Hier";
  return dateDeCle(k).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}
function momentAuto(d = new Date()) {
  const m = d.getHours() * 60 + d.getMinutes();
  if (m < 10 * 60 + 15) return "petitdej";
  if (m < 12 * 60) return "colmatin";
  if (m < 15 * 60) return "dejeuner";
  if (m < 18 * 60 + 30) return "colaprem";
  if (m < 21 * 60 + 30) return "diner";
  return "colsoir";
}
function jour(k) {
  if (!S.journal[k]) S.journal[k] = { repas: [], eau: 0 };
  return S.journal[k];
}
function totaux(k) {
  const j = S.journal[k];
  if (!j) return { kcal: 0, prot: 0 };
  return j.repas.reduce((t, r) => ({ kcal: t.kcal + (r.kcal || 0), prot: t.prot + (r.prot || 0) }), { kcal: 0, prot: 0 });
}

let toastMinuteur;
function toast(msg, ms = 2600) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastMinuteur);
  toastMinuteur = setTimeout(() => { t.hidden = true; }, ms);
}

/* =========================================================
   Calculs nutritionnels
   ========================================================= */
function poidsActuel() {
  if (S.pesees.length) return [...S.pesees].sort((a, b) => a.date.localeCompare(b.date)).at(-1).kg;
  return S.profil.poidsDepart;
}
function metabolismeBase() {
  const p = S.profil;
  return 10 * poidsActuel() + 6.25 * p.taille - 5 * p.age + (p.sexe === "H" ? 5 : -161);
}
function besoinEntretien() { return metabolismeBase() * S.profil.activite; }
function cibleKcal() {
  if (S.profil.cibleManuelle) return S.profil.cibleManuelle;
  return Math.round((besoinEntretien() + S.profil.surplus) / 50) * 50;
}
function cibleProt() { return Math.round(1.6 * poidsActuel()); }

function rythmeKgSemaine(joursMin = 14) {
  const p = [...S.pesees].sort((a, b) => a.date.localeCompare(b.date));
  if (p.length < 2) return null;
  const dernier = p.at(-1);
  const limite = decalerJour(dernier.date, -35);
  const debut = p.find((x) => x.date >= limite) || p[0];
  const jours = (dateDeCle(dernier.date) - dateDeCle(debut.date)) / 864e5;
  if (jours < joursMin) return null;
  return ((dernier.kg - debut.kg) / jours) * 7;
}

/* =========================================================
   Navigation
   ========================================================= */
let vue = "jour";
let jourVu = cleJour();
const ui = { categorie: "tout", recherche: "", moment: null };

function aller(v) {
  vue = v;
  ui.moment = null;
  $$("nav.bas button").forEach((b) => b.classList.toggle("actif", b.dataset.vue === v));
  rendre();
  window.scrollTo(0, 0);
}
$$("nav.bas button").forEach((b) => b.addEventListener("click", () => aller(b.dataset.vue)));

function rendre() {
  const app = $("#app");
  if (!S.configure) { $("#nav").hidden = true; app.innerHTML = vueAccueil(); lierAccueil(); return; }
  $("#nav").hidden = false;
  const vues = { jour: [vueJour, lierJour], ajout: [vueAjout, lierAjout], progres: [vueProgres, lierProgres], rappels: [vueRappels, lierRappels], reglages: [vueReglages, lierReglages] };
  const [html, lier] = vues[vue];
  app.innerHTML = html();
  lier();
}

/* =========================================================
   Accueil (premier lancement)
   ========================================================= */
function champsProfil(p) {
  return `
    <label>Prénom</label><input id="f-prenom" value="${esc(p.prenom)}">
    <div class="ligne2">
      <div><label>Âge</label><input id="f-age" type="number" inputmode="numeric" value="${p.age}"></div>
      <div><label>Formule de calcul</label>
        <select id="f-sexe"><option value="F" ${p.sexe === "F" ? "selected" : ""}>Femme</option><option value="H" ${p.sexe === "H" ? "selected" : ""}>Homme</option></select></div>
    </div>
    <div class="ligne3">
      <div><label>Taille (cm)</label><input id="f-taille" type="number" inputmode="numeric" value="${p.taille}"></div>
      <div><label>Poids départ</label><input id="f-poids" type="number" inputmode="decimal" step="0.1" value="${p.poidsDepart}"></div>
      <div><label>Poids cible</label><input id="f-cible" type="number" inputmode="decimal" step="0.1" value="${p.poidsCible}"></div>
    </div>
    <label>Activité physique</label>
    <select id="f-activite">
      ${[[1.2, "Faible (peu de marche, assis·e)"], [1.375, "Légère (marche, sport 1 à 3 fois/sem.)"], [1.55, "Modérée (sport 3 à 5 fois/sem.)"], [1.725, "Élevée (sport presque tous les jours)"]]
        .map(([v, t]) => `<option value="${v}" ${p.activite == v ? "selected" : ""}>${t}</option>`).join("")}
    </select>
    <label>Rythme de prise de poids</label>
    <select id="f-surplus">
      ${[[300, "Doux : environ +0,3 kg par semaine"], [450, "Conseillé : environ +0,4 kg par semaine"], [600, "Rapide : environ +0,5 kg par semaine"]]
        .map(([v, t]) => `<option value="${v}" ${p.surplus == v ? "selected" : ""}>${t}</option>`).join("")}
    </select>`;
}
function lireProfil() {
  const n = (id) => parseFloat($(id).value.replace(",", "."));
  const p = S.profil;
  p.prenom = $("#f-prenom").value.trim() || "toi";
  p.age = n("#f-age") || p.age;
  p.sexe = $("#f-sexe").value;
  p.taille = n("#f-taille") || p.taille;
  p.poidsDepart = n("#f-poids") || p.poidsDepart;
  p.poidsCible = n("#f-cible") || p.poidsCible;
  p.activite = n("#f-activite");
  p.surplus = n("#f-surplus");
}

function vueAccueil() {
  return `
    <header class="haut"><div><h1>Bienvenue 👋</h1><div class="sous">Ton assistant pour prendre du poids sereinement</div></div></header>
    <div class="carte orange">
      <p><b>Comment ça marche</b></p>
      <p>1. Tu notes ce que tu manges (liste, photo ou description).<br>
      2. L'app calcule tes calories et te dit combien il en reste.<br>
      3. Elle te rappelle de manger et te propose des collations.</p>
    </div>
    <div class="carte">
      <h2>Ton profil</h2>
      ${champsProfil(S.profil)}
      <p class="petit" style="margin-top:12px">Ces chiffres servent à estimer ton besoin en calories. Fais valider l'objectif par ton médecin.</p>
      <div class="espace"></div>
      <button class="plein" id="commencer">Commencer</button>
    </div>`;
}
function lierAccueil() {
  $("#commencer").onclick = () => {
    lireProfil();
    S.configure = true;
    if (!S.pesees.length) S.pesees.push({ date: cleJour(), kg: S.profil.poidsDepart });
    sauver();
    aller("jour");
    toast(`Ton objectif : ${nf(cibleKcal())} kcal par jour`, 4000);
  };
}

/* =========================================================
   Vue « Aujourd'hui »
   ========================================================= */
function anneau(val, cible) {
  const r = 56, c = 2 * Math.PI * r;
  const pct = Math.min(1, val / cible);
  const couleur = pct >= 1 ? "var(--vert)" : "var(--orange)";
  return `<svg width="132" height="132" viewBox="0 0 132 132">
    <circle cx="66" cy="66" r="${r}" fill="none" stroke="var(--ligne)" stroke-width="12"/>
    <circle cx="66" cy="66" r="${r}" fill="none" stroke="${couleur}" stroke-width="12" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - pct)}" style="transition:stroke-dashoffset .5s"/>
  </svg>`;
}

function prochainsRappels() {
  const m = minutes(heureMaintenant());
  return S.rappels.filter((r) => r.actif && minutes(r.heure) > m).sort((a, b) => minutes(a.heure) - minutes(b.heure));
}

function recommandation() {
  const t = totaux(cleJour());
  const reste = cibleKcal() - t.kcal;
  const resteProt = cibleProt() - t.prot;
  const prochains = prochainsRappels();
  const heure = new Date().getHours();
  if (reste <= 0) {
    return `<div class="carte vert"><b>Objectif atteint, bravo ! 🎉</b><p class="petit">Tu as mangé ${nf(t.kcal)} kcal aujourd'hui. Une petite collation en plus reste une bonne idée si tu as faim.</p></div>`;
  }
  const prises = Math.max(1, prochains.length || (heure < 23 ? 1 : 0));
  const parPrise = reste / prises;
  const boosts = ALIMENTS.filter((a) => a.boost);
  const graine = new Date().getDate() + new Date().getHours();
  const tries = boosts
    .map((a, i) => ({ a, score: Math.abs(a.k - parPrise) - (resteProt > 30 ? a.pr * 4 : 0) + ((i + graine) % 5) * 15 }))
    .sort((x, y) => x.score - y.score).slice(0, 3).map((x) => x.a);
  const suivant = prochains[0];
  return `<div class="carte orange">
    <h2>💡 Ce que je te conseille</h2>
    <p>Il te reste <b>${nf(reste)} kcal</b>${resteProt > 0 ? ` et <b>${nf(resteProt)} g de protéines</b>` : ""}
    ${prochains.length > 1 ? `, soit environ <b>${nf(parPrise)} kcal</b> à chacune de tes ${prochains.length} prochaines prises.` : "."}</p>
    ${suivant ? `<p class="petit">Prochaine prise : <b>${esc(suivant.label)}</b> à ${suivant.heure}</p>` : ""}
    <p class="petit" style="margin-top:8px">Idées qui tombent bien :</p>
    ${tries.map((a) => `<button class="aliment" data-ajout-rapide="${esc(a.n)}"><span class="nom">${esc(a.n)}<small>${esc(a.p)}</small></span><span class="kcal">${a.k} kcal</span></button>`).join("")}
  </div>`;
}

function alerteOubli() {
  const j = S.journal[cleJour()];
  const m = minutes(heureMaintenant());
  const passes = S.rappels.filter((r) => r.actif && m - minutes(r.heure) >= 45 && m - minutes(r.heure) <= 180);
  const oublie = passes.find((r) => {
    const debut = minutes(r.heure) - 60;
    return !(j && j.repas.some((x) => minutes(x.heure) >= debut));
  });
  if (!oublie) return "";
  return `<div class="carte alerte"><b>As-tu pris ton ${esc(oublie.label.toLowerCase())} (${oublie.heure}) ?</b>
    <p class="petit">Rien n'est noté depuis. Si tu as mangé, ajoute-le ; sinon, prends quelque chose maintenant, même petit.</p>
    <button class="second" data-vue-aller="ajout">Ajouter un repas</button></div>`;
}

function vueJour() {
  const auj = jourVu === cleJour();
  const t = totaux(jourVu);
  const cible = cibleKcal(), cp = cibleProt();
  const j = S.journal[jourVu] || { repas: [], eau: 0 };
  const astuce = ASTUCES[(dateDeCle(jourVu).getDate()) % ASTUCES.length];
  const groupes = MOMENTS.map((m) => ({ ...m, items: j.repas.filter((r) => r.moment === m.id) })).filter((g) => g.items.length);
  return `
    <header class="haut">
      <div><h1>Bonjour ${esc(S.profil.prenom)}</h1><div class="sous">${new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</div></div>
      <button class="second" id="installer" hidden>Installer</button>
    </header>
    <div class="carte">
      <div class="nav-jour"><button class="lien" id="jour-prec">‹</button><b>${jourLisible(jourVu)}</b><button class="lien" id="jour-suiv" ${auj ? "disabled" : ""}>›</button></div>
      <div class="anneau-bloc" style="margin-top:8px">
        <div class="anneau">${anneau(t.kcal, cible)}
          <div class="milieu"><span class="gros">${nf(t.kcal)}</span><span class="petit">/ ${nf(cible)} kcal</span></div></div>
        <div class="chiffres">
          <div class="petit">${t.kcal >= cible ? "Objectif atteint" : "Encore à manger"}</div>
          <div class="val">${t.kcal >= cible ? "✓" : nf(cible - t.kcal) + " kcal"}</div>
          <div class="petit" style="margin-top:10px">Protéines ${nf(t.prot)} / ${cp} g</div>
          <div class="barre"><div style="width:${Math.min(100, (t.prot / cp) * 100)}%"></div></div>
        </div>
      </div>
    </div>
    ${auj ? alerteOubli() : ""}
    <div class="carte bleu">
      <div style="display:flex;justify-content:space-between;align-items:center"><b>💧 Eau</b><span class="petit">${j.eau} / ${S.profil.eauObjectif} verres</span></div>
      <div class="verres">${Array.from({ length: Math.max(S.profil.eauObjectif, j.eau + 1) }, (_, i) => `<button class="verre ${i < j.eau ? "plein" : ""}" data-verre="${i}" aria-label="Verre ${i + 1}"></button>`).join("")}</div>
    </div>
    ${auj ? recommandation() : ""}
    <div class="carte">
      <h2>Mes repas</h2>
      ${groupes.length ? groupes.map((g) => `<div class="moment"><h3><span>${g.nom}</span><span>${nf(g.items.reduce((s, r) => s + r.kcal, 0))} kcal</span></h3>
        ${g.items.map((r) => `<div class="entree"><div class="nom">${esc(r.nom)}<small>${esc(r.portion || "")} · ${r.heure}${r.source === "photo" ? " · 📷" : r.source === "ia" ? " · ✍️" : ""}</small></div>
          <span class="kcal">${nf(r.kcal)}</span><button class="x" data-suppr="${r.id}" aria-label="Supprimer">×</button></div>`).join("")}</div>`).join("")
        : `<p class="vide">Rien de noté ${auj ? "pour l'instant" : "ce jour-là"}.</p>`}
      <div class="espace"></div>
      <button class="plein" data-vue-aller="ajout">+ Ajouter un repas</button>
    </div>
    <div class="carte vert"><b>Astuce</b><p class="petit">${esc(astuce)}</p></div>`;
}

function lierJour() {
  $("#jour-prec").onclick = () => { jourVu = decalerJour(jourVu, -1); rendre(); };
  $("#jour-suiv").onclick = () => { if (jourVu < cleJour()) { jourVu = decalerJour(jourVu, 1); rendre(); } };
  $$("[data-verre]").forEach((b) => b.onclick = () => {
    const j = jour(jourVu), i = +b.dataset.verre;
    j.eau = i < j.eau ? i : i + 1;
    sauver(); rendre();
  });
  $$("[data-suppr]").forEach((b) => b.onclick = () => {
    const j = jour(jourVu);
    j.repas = j.repas.filter((r) => r.id !== b.dataset.suppr);
    sauver(); rendre(); toast("Supprimé");
  });
  $$("[data-ajout-rapide]").forEach((b) => b.onclick = () => {
    const a = ALIMENTS.find((x) => x.n === b.dataset.ajoutRapide);
    if (a) ouvrirPortion(a);
  });
  $$("[data-vue-aller]").forEach((b) => b.onclick = () => aller(b.dataset.vueAller));
  majBoutonInstaller();
}

/* =========================================================
   Ajout d'un repas
   ========================================================= */
function ajouterEntree({ nom, portion, kcal, prot, source = "liste", moment }) {
  const k = cleJour();
  jour(k).repas.push({
    id: uid(), nom, portion, kcal: Math.round(kcal), prot: arr(prot || 0, 1),
    moment: moment || ui.moment || momentAuto(), heure: heureMaintenant(), source,
  });
  jourVu = k;
  sauver();
}

function recents() {
  const vus = new Map();
  Object.keys(S.journal).sort().reverse().forEach((k) => S.journal[k].repas.slice().reverse().forEach((r) => {
    if (r.source === "liste" && !vus.has(r.nom)) vus.set(r.nom, r);
  }));
  return [...vus.values()].slice(0, 6).map((r) => ALIMENTS.find((a) => a.n === r.nom)).filter(Boolean);
}

function normaliser(s) { return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }

function listeAliments() {
  const q = normaliser(ui.recherche.trim());
  let l = ALIMENTS;
  if (ui.categorie !== "tout") l = l.filter((a) => a.c === ui.categorie);
  if (q) l = ALIMENTS.filter((a) => normaliser(a.n).includes(q));
  if (!l.length) return `<p class="vide">Aucun aliment trouvé. Essaie « Décrire » ou « Manuel ».</p>`;
  return l.map((a) => `<button class="aliment" data-aliment="${esc(a.n)}"><span class="nom">${esc(a.n)}${a.boost ? '<span class="badge">boost</span>' : ""}<small>${esc(a.p)} · ${a.pr} g prot.</small></span><span class="kcal">${a.k}</span></button>`).join("");
}

function vueAjout() {
  const m = ui.moment || momentAuto();
  const rec = recents();
  return `
    <header class="haut"><div><h1>Ajouter un repas</h1><div class="sous">${heureMaintenant()}</div></div></header>
    <div class="actions3">
      <button id="btn-photo"><span class="ico">📷</span>Photo</button>
      <button id="btn-decrire" class="second"><span class="ico">✍️</span>Décrire</button>
      <button id="btn-manuel" class="second"><span class="ico">🔢</span>Manuel</button>
    </div>
    <input type="file" id="photo-input" accept="image/*" capture="environment" hidden>
    <label>Moment</label>
    <select id="moment">${MOMENTS.map((x) => `<option value="${x.id}" ${x.id === m ? "selected" : ""}>${x.nom}</option>`).join("")}</select>
    ${rec.length && !ui.recherche ? `<h3>Récents</h3>${rec.map((a) => `<button class="aliment" data-aliment="${esc(a.n)}"><span class="nom">${esc(a.n)}<small>${esc(a.p)}</small></span><span class="kcal">${a.k}</span></button>`).join("")}` : ""}
    <h3>Chercher un aliment</h3>
    <input id="recherche" type="search" placeholder="ex : couscous, dattes, lait…" value="${esc(ui.recherche)}">
    <div class="puces">${CATEGORIES.map((c) => `<button class="puce ${c.id === ui.categorie ? "actif" : ""}" data-cat="${c.id}">${c.nom}</button>`).join("")}</div>
    <div id="liste">${listeAliments()}</div>`;
}

function lierListe() {
  $$("[data-aliment]").forEach((b) => b.onclick = () => ouvrirPortion(ALIMENTS.find((a) => a.n === b.dataset.aliment)));
}
function lierAjout() {
  $("#moment").onchange = (e) => { ui.moment = e.target.value; };
  $("#recherche").oninput = (e) => { ui.recherche = e.target.value; $("#liste").innerHTML = listeAliments(); lierListe(); };
  $$("[data-cat]").forEach((b) => b.onclick = () => { ui.categorie = b.dataset.cat; ui.recherche = ""; rendre(); });
  $("#btn-photo").onclick = () => {
    if (!S.gemini.cle) return demanderCle();
    $("#photo-input").click();
  };
  $("#photo-input").onchange = (e) => { const f = e.target.files[0]; e.target.value = ""; if (f) analyserPhoto(f); };
  $("#btn-decrire").onclick = () => { if (!S.gemini.cle) return demanderCle(); ouvrirDescription(); };
  $("#btn-manuel").onclick = ouvrirManuel;
  lierListe();
}

/* Feuilles modales */
function feuille(html) {
  fermerFeuille();
  const v = document.createElement("div");
  v.className = "voile";
  v.innerHTML = `<div class="feuille">${html}</div>`;
  v.addEventListener("click", (e) => { if (e.target === v) fermerFeuille(); });
  document.body.appendChild(v);
  return v;
}
function fermerFeuille() { $$(".voile").forEach((v) => v.remove()); }

function ouvrirPortion(a) {
  if (!a) return;
  let q = 1;
  const v = feuille(`
    <h2>${esc(a.n)}</h2>
    <p class="petit">Portion de référence : ${esc(a.p)}</p>
    <div class="portions">${[0.5, 1, 1.5, 2, 3].map((x) => `<button data-q="${x}" class="${x === 1 ? "actif" : ""}">×${String(x).replace(".", ",")}</button>`).join("")}</div>
    <div class="carte centre"><span class="gros" id="p-kcal" style="font-size:1.6rem;font-weight:800">${a.k}</span> kcal · <span id="p-prot">${a.pr}</span> g de protéines</div>
    <button class="plein" id="p-ok">Ajouter</button>
    <div class="espace"></div><button class="plein second" id="p-annuler">Annuler</button>`);
  $$("[data-q]", v).forEach((b) => b.onclick = () => {
    q = +b.dataset.q;
    $$("[data-q]", v).forEach((x) => x.classList.toggle("actif", x === b));
    $("#p-kcal", v).textContent = nf(a.k * q);
    $("#p-prot", v).textContent = dec(a.pr * q, 1);
  });
  $("#p-annuler", v).onclick = fermerFeuille;
  $("#p-ok", v).onclick = () => {
    const portion = q === 1 ? a.p : `${String(q).replace(".", ",")} × ${a.p}`;
    ajouterEntree({ nom: a.n, portion, kcal: a.k * q, prot: a.pr * q, source: "liste" });
    fermerFeuille();
    toast(`+${nf(a.k * q)} kcal ajoutées`);
    aller("jour");
  };
}

function ouvrirManuel() {
  const v = feuille(`
    <h2>Ajout manuel</h2>
    <label>Nom</label><input id="m-nom" placeholder="ex : plat de ma mère">
    <div class="ligne2"><div><label>Calories (kcal)</label><input id="m-kcal" type="number" inputmode="numeric"></div>
    <div><label>Protéines (g, facultatif)</label><input id="m-prot" type="number" inputmode="decimal"></div></div>
    <div class="espace"></div><button class="plein" id="m-ok">Ajouter</button>
    <div class="espace"></div><button class="plein second" id="m-annuler">Annuler</button>`);
  $("#m-annuler", v).onclick = fermerFeuille;
  $("#m-ok", v).onclick = () => {
    const kcal = parseFloat($("#m-kcal", v).value);
    if (!kcal) return toast("Indique les calories");
    ajouterEntree({ nom: $("#m-nom", v).value.trim() || "Repas", portion: "", kcal, prot: parseFloat($("#m-prot", v).value) || 0, source: "manuel" });
    fermerFeuille(); toast(`+${nf(kcal)} kcal ajoutées`); aller("jour");
  };
}

/* =========================================================
   Analyse par IA (Google Gemini, offre gratuite)
   ========================================================= */
const API_GEMINI = "https://generativelanguage.googleapis.com/v1beta";

function demanderCle() {
  const v = feuille(`
    <h2>Activer l'analyse par photo</h2>
    <p>L'analyse utilise l'IA gratuite de Google (Gemini). Il te faut une clé gratuite, à créer une seule fois :</p>
    <p class="petit">1. Ouvre <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> et connecte-toi avec ton compte Google.<br>
    2. Appuie sur « Create API key » (Créer une clé API).<br>
    3. Copie la clé et colle-la ci-dessous.</p>
    <label>Clé API Gemini</label><input id="k-cle" type="password" autocomplete="off" placeholder="AIza…">
    <p class="petit">La clé reste sur ton téléphone. Les photos sont envoyées à Google pour l'analyse : avec l'offre gratuite, Google peut s'en servir pour améliorer ses services. Ne photographie que ton assiette.</p>
    <button class="plein" id="k-ok">Enregistrer et tester</button>
    <div class="espace"></div><button class="plein second" id="k-annuler">Plus tard</button>`);
  $("#k-annuler", v).onclick = fermerFeuille;
  $("#k-ok", v).onclick = async () => {
    const cle = $("#k-cle", v).value.trim();
    if (!cle) return toast("Colle ta clé");
    const b = $("#k-ok", v);
    b.disabled = true; b.innerHTML = '<span class="chargement"></span> Test…';
    try {
      S.gemini.cle = cle;
      S.gemini.modeles = await listerModeles(cle);
      sauver(); fermerFeuille(); toast("Clé enregistrée, l'analyse est prête ✓");
      if (vue === "reglages") rendre();
    } catch (e) {
      S.gemini.cle = ""; sauver();
      b.disabled = false; b.textContent = "Enregistrer et tester";
      toast(e.message, 5000);
    }
  };
}

async function erreurGemini(r) {
  let detail = "";
  try { detail = (await r.json()).error?.message || ""; } catch (e) { /* rien */ }
  const err = new Error(
    r.status === 400 && /API key/i.test(detail) ? "Clé API invalide. Vérifie-la dans Réglages." :
    r.status === 403 ? "Clé refusée par Google. Vérifie-la dans Réglages." :
    r.status === 429 ? "Limite gratuite atteinte pour le moment. Réessaie dans une minute (ou demain)." :
    `Erreur de l'IA (${r.status}). ${detail}`.trim());
  err.status = r.status;
  return err;
}

async function listerModeles(cle) {
  const r = await fetch(`${API_GEMINI}/models?pageSize=200`, { headers: { "x-goog-api-key": cle } });
  if (!r.ok) throw await erreurGemini(r);
  const j = await r.json();
  const ok = (j.models || []).filter((m) =>
    (m.supportedGenerationMethods || []).includes("generateContent") &&
    /gemini-[\d.]+-flash/.test(m.name) && !/(tts|image|audio|live|embedding|thinking|exp)/i.test(m.name));
  const score = (m) => {
    const v = parseFloat((m.name.match(/gemini-([\d.]+)/) || [])[1] || 0);
    return v * 100 - (/lite/.test(m.name) ? 40 : 0) - (/preview/.test(m.name) ? 15 : 0) - (/-\d{3}$/.test(m.name) ? 1 : 0);
  };
  const noms = ok.sort((a, b) => score(b) - score(a)).map((m) => m.name.replace("models/", ""));
  if (!noms.length) noms.push("gemini-2.5-flash", "gemini-2.0-flash");
  return noms;
}

const CONSIGNE_IA = `Tu es un assistant nutrition. Identifie chaque aliment ou plat (y compris les plats tunisiens et maghrébins : couscous, lablabi, ojja, brik, kafteji, mloukhia, makrouna, etc.).
Estime la portion visible, les calories et les protéines de chaque élément. Sois réaliste : n'oublie pas l'huile de cuisson, les sauces et le pain s'ils sont présents.
Réponds UNIQUEMENT en JSON, en français, au format :
{"aliments":[{"nom":"...","portion":"...","kcal":0,"proteines_g":0}],"commentaire":"une phrase courte et bienveillante, avec une idée pour ajouter des calories à ce repas"}
Si l'image ne montre pas de nourriture, renvoie {"aliments":[],"commentaire":"Je ne vois pas de nourriture sur cette photo."}`;

async function appelGemini(modele, parts) {
  const r = await fetch(`${API_GEMINI}/models/${modele}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": S.gemini.cle },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: "application/json", temperature: 0.2 } }),
  });
  if (!r.ok) throw await erreurGemini(r);
  const j = await r.json();
  const texte = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join("");
  const propre = texte.replace(/^```(json)?/i, "").replace(/```$/, "").trim();
  const d = JSON.parse(propre);
  return { aliments: Array.isArray(d.aliments) ? d.aliments : [], commentaire: d.commentaire || "" };
}

async function analyserIA(parts) {
  if (!S.gemini.modeles?.length) { S.gemini.modeles = await listerModeles(S.gemini.cle); sauver(); }
  const ordre = [S.gemini.modele, ...S.gemini.modeles].filter((x, i, t) => x && t.indexOf(x) === i).slice(0, 4);
  let derniere;
  for (const m of ordre) {
    try {
      const res = await appelGemini(m, parts);
      if (S.gemini.modele !== m) { S.gemini.modele = m; sauver(); }
      return res;
    } catch (e) {
      derniere = e;
      if (e.status === 403 || (e.status === 400 && /invalide/.test(e.message))) throw e;
    }
  }
  throw derniere;
}

function redimensionner(fichier, max = 1024) {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src);
      ok(c.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = () => ko(new Error("Impossible de lire la photo."));
    img.src = URL.createObjectURL(fichier);
  });
}

async function analyserPhoto(fichier) {
  let dataUrl;
  try { dataUrl = await redimensionner(fichier); } catch (e) { return toast(e.message); }
  const v = feuille(`
    <h2>Analyse de ton assiette</h2>
    <img class="apercu-photo" src="${dataUrl}" alt="Photo du repas">
    <label>Précision (facultatif)</label>
    <input id="ia-indice" placeholder="ex : couscous à l'agneau, grande assiette">
    <div class="espace"></div>
    <button class="plein" id="ia-go">Analyser</button>
    <div id="ia-resultat"></div>
    <div class="espace"></div><button class="plein second" id="ia-annuler">Annuler</button>`);
  $("#ia-annuler", v).onclick = fermerFeuille;
  $("#ia-go", v).onclick = () => lancerAnalyse(v, () => {
    const indice = $("#ia-indice", v).value.trim();
    return [
      { text: CONSIGNE_IA + (indice ? `\nPrécision donnée par l'utilisateur : ${indice}` : "") },
      { inline_data: { mime_type: "image/jpeg", data: dataUrl.split(",")[1] } },
    ];
  }, "photo");
}

function ouvrirDescription() {
  const v = feuille(`
    <h2>Décris ton repas</h2>
    <p class="petit">Écris ce que tu as mangé, avec les quantités si possible. L'IA estime les calories.</p>
    <textarea id="ia-texte" placeholder="ex : une assiette de makrouna avec du poulet, un quart de baguette et un verre de jus d'orange"></textarea>
    <div class="espace"></div>
    <button class="plein" id="ia-go">Estimer</button>
    <div id="ia-resultat"></div>
    <div class="espace"></div><button class="plein second" id="ia-annuler">Annuler</button>`);
  $("#ia-annuler", v).onclick = fermerFeuille;
  $("#ia-go", v).onclick = () => {
    const t = $("#ia-texte", v).value.trim();
    if (!t) return toast("Écris ce que tu as mangé");
    lancerAnalyse(v, () => [{ text: CONSIGNE_IA + `\nRepas décrit par l'utilisateur (pas d'image) : ${t}` }], "ia");
  };
}

async function lancerAnalyse(v, construire, source) {
  const b = $("#ia-go", v), zone = $("#ia-resultat", v);
  b.disabled = true; b.innerHTML = '<span class="chargement"></span> Analyse en cours…';
  zone.innerHTML = "";
  try {
    const res = await analyserIA(construire());
    b.hidden = true;
    afficherResultatIA(v, zone, res, source);
  } catch (e) {
    b.disabled = false; b.textContent = "Réessayer";
    zone.innerHTML = `<div class="carte alerte"><p>${esc(e.message || "L'analyse n'a pas marché.")}</p><p class="petit">Tu peux aussi choisir dans la liste ou saisir à la main.</p></div>`;
  }
}

function afficherResultatIA(v, zone, res, source) {
  if (!res.aliments.length) {
    zone.innerHTML = `<div class="carte"><p>${esc(res.commentaire || "Rien de reconnu.")}</p></div>`;
    return;
  }
  zone.innerHTML = `
    <h3>Ce que l'IA a trouvé (tu peux corriger)</h3>
    ${res.aliments.map((a, i) => `<div class="ia-ligne">
      <input type="checkbox" data-ia-coche="${i}" checked>
      <div>${esc(a.nom)}<div class="petit">${esc(a.portion || "")} · ${dec(+a.proteines_g || 0, 1)} g prot.</div></div>
      <input type="number" inputmode="numeric" data-ia-kcal="${i}" value="${Math.round(+a.kcal || 0)}"></div>`).join("")}
    <p style="text-align:right"><b>Total : <span id="ia-total"></span> kcal</b></p>
    ${res.commentaire ? `<div class="carte vert"><p class="petit">${esc(res.commentaire)}</p></div>` : ""}
    <p class="petit">Ce sont des estimations : en cas de doute, corrige les chiffres.</p>
    <button class="plein vert" id="ia-ajouter">Ajouter au journal</button>`;
  const total = () => {
    const t = res.aliments.reduce((s, _, i) => s + ($(`[data-ia-coche="${i}"]`, zone).checked ? (+$(`[data-ia-kcal="${i}"]`, zone).value || 0) : 0), 0);
    $("#ia-total", zone).textContent = nf(t);
  };
  $$("input", zone).forEach((x) => x.addEventListener("input", total));
  total();
  $("#ia-ajouter", zone).onclick = () => {
    let somme = 0;
    res.aliments.forEach((a, i) => {
      if (!$(`[data-ia-coche="${i}"]`, zone).checked) return;
      const kcal = +$(`[data-ia-kcal="${i}"]`, zone).value || 0;
      const ratio = a.kcal ? kcal / a.kcal : 1;
      somme += kcal;
      ajouterEntree({ nom: String(a.nom || "Aliment"), portion: String(a.portion || ""), kcal, prot: (+a.proteines_g || 0) * ratio, source });
    });
    fermerFeuille(); toast(`+${nf(somme)} kcal ajoutées`); aller("jour");
  };
}

/* =========================================================
   Vue « Progrès »
   ========================================================= */
function graphPoids() {
  const p = [...S.pesees].sort((a, b) => a.date.localeCompare(b.date));
  if (p.length < 2) return `<p class="vide">Le graphique apparaît après ta deuxième pesée.</p>`;
  const W = 320, H = 170, g = 34, d = 10, h = 14, b = 24;
  const t0 = dateDeCle(p[0].date).getTime(), t1 = Math.max(dateDeCle(p.at(-1).date).getTime(), t0 + 864e5);
  const kgs = p.map((x) => x.kg);
  const min = Math.floor(Math.min(...kgs) - 1), max = Math.ceil(Math.max(...kgs, Math.min(S.profil.poidsCible, Math.max(...kgs) + 5)));
  const X = (t) => g + ((t - t0) / (t1 - t0)) * (W - g - d);
  const Y = (k) => h + (1 - (k - min) / (max - min)) * (H - h - b);
  const pts = p.map((x) => `${X(dateDeCle(x.date).getTime()).toFixed(1)},${Y(x.kg).toFixed(1)}`).join(" ");
  const graduations = [min, (min + max) / 2, max].map((k) => `<text x="${g - 6}" y="${Y(k) + 4}" text-anchor="end" font-size="10" fill="var(--doux)">${dec(k, 1)}</text><line x1="${g}" x2="${W - d}" y1="${Y(k)}" y2="${Y(k)}" stroke="var(--ligne)"/>`).join("");
  const cibleVisible = S.profil.poidsCible <= max;
  const fmt = (k) => dateDeCle(k).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  return `<svg class="graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Courbe de poids">
    ${graduations}
    ${cibleVisible ? `<line x1="${g}" x2="${W - d}" y1="${Y(S.profil.poidsCible)}" y2="${Y(S.profil.poidsCible)}" stroke="var(--vert)" stroke-dasharray="4 4"/><text x="${W - d}" y="${Y(S.profil.poidsCible) - 4}" text-anchor="end" font-size="10" fill="var(--vert)">objectif</text>` : ""}
    <polyline points="${pts}" fill="none" stroke="var(--orange)" stroke-width="2.5" stroke-linejoin="round"/>
    ${p.map((x) => `<circle cx="${X(dateDeCle(x.date).getTime())}" cy="${Y(x.kg)}" r="3.5" fill="var(--orange)"/>`).join("")}
    <text x="${g}" y="${H - 6}" font-size="10" fill="var(--doux)">${fmt(p[0].date)}</text>
    <text x="${W - d}" y="${H - 6}" font-size="10" fill="var(--doux)" text-anchor="end">${fmt(p.at(-1).date)}</text>
  </svg>`;
}

function graphSemaine() {
  const cible = cibleKcal();
  const jours = Array.from({ length: 7 }, (_, i) => decalerJour(cleJour(), i - 6));
  const vals = jours.map((k) => totaux(k).kcal);
  const max = Math.max(cible * 1.2, ...vals);
  const W = 320, H = 140, b = 20, larg = (W - 20) / 7;
  const Y = (v) => (H - b) - (v / max) * (H - b - 8);
  return `<svg class="graph" viewBox="0 0 ${W} ${H}" role="img" aria-label="Calories des 7 derniers jours">
    ${vals.map((v, i) => `<rect x="${10 + i * larg + 6}" y="${Y(v)}" width="${larg - 12}" height="${(H - b) - Y(v)}" rx="5" fill="${v >= cible ? "var(--vert)" : "var(--orange)"}" opacity="${v ? 1 : .25}"/>
      <text x="${10 + i * larg + larg / 2}" y="${H - 5}" font-size="10" text-anchor="middle" fill="var(--doux)">${dateDeCle(jours[i]).toLocaleDateString("fr-FR", { weekday: "narrow" })}</text>`).join("")}
    <line x1="10" x2="${W - 10}" y1="${Y(cible)}" y2="${Y(cible)}" stroke="var(--texte)" stroke-dasharray="4 4" opacity=".5"/>
  </svg>`;
}

function conseilAjustement() {
  const r = rythmeKgSemaine();
  const jours7 = Array.from({ length: 7 }, (_, i) => totaux(decalerJour(cleJour(), -i)).kcal).filter((v) => v > 0);
  const moy = jours7.length ? jours7.reduce((a, b) => a + b, 0) / jours7.length : 0;
  if (r === null) return `<div class="carte bleu"><b>Ajustement automatique</b><p class="petit">Pèse-toi une fois par semaine. Après 2 semaines, je te dirai si ton objectif de calories doit bouger.</p></div>`;
  const respect = moy && moy >= cibleKcal() * 0.9;
  if (r < 0.2 && !respect) return `<div class="carte orange"><b>Tu prends ${dec(r, 2)} kg par semaine</b><p class="petit">Tu manges en moyenne ${nf(moy)} kcal sur ${nf(cibleKcal())}. Avant de changer l'objectif, essaie d'atteindre ta cible chaque jour : ajoute une collation « boost ».</p></div>`;
  if (r < 0.2) return `<div class="carte orange"><b>Tu prends ${dec(r, 2)} kg par semaine : un peu lent</b><p class="petit">Tu atteins bien ta cible : tu peux l'augmenter d'environ 150 kcal. Parles-en à ton médecin à ta prochaine visite.</p>
    <button class="second" id="ajuster" data-delta="150">Augmenter de 150 kcal</button></div>`;
  if (r > 0.75) return `<div class="carte orange"><b>Tu prends ${dec(r, 2)} kg par semaine : c'est rapide</b><p class="petit">Une prise trop rapide se fait surtout en graisse. Tu peux réduire d'environ 150 kcal, et en parler à ton médecin.</p>
    <button class="second" id="ajuster" data-delta="-150">Réduire de 150 kcal</button></div>`;
  return `<div class="carte vert"><b>Bon rythme : +${dec(r, 2)} kg par semaine 👍</b><p class="petit">Continue comme ça, ton objectif actuel est adapté.</p></div>`;
}

function vueProgres() {
  const p = S.profil, act = poidsActuel();
  const depart = S.pesees.length ? [...S.pesees].sort((a, b) => a.date.localeCompare(b.date))[0].kg : p.poidsDepart;
  const gagne = act - depart, reste = Math.max(0, p.poidsCible - act);
  const r = rythmeKgSemaine(7);
  const rythmeCalc = r && r > 0.05 ? r : p.surplus / 1100;
  const semaines = reste / rythmeCalc;
  const arrivee = new Date(Date.now() + semaines * 7 * 864e5);
  const pesees = [...S.pesees].sort((a, b) => b.date.localeCompare(a.date));
  const imc = act / (p.taille / 100) ** 2;
  return `
    <header class="haut"><div><h1>Mes progrès</h1><div class="sous">Objectif : ${p.poidsCible} kg</div></div></header>
    <div class="carte">
      <h2>Me peser</h2>
      <div class="ligne2"><input id="pesee" type="number" inputmode="decimal" step="0.1" placeholder="Poids en kg" value="">
      <button id="peser">Enregistrer</button></div>
      <p class="petit">Une fois par semaine, le même jour, le matin à jeun.</p>
    </div>
    <div class="stats">
      <div class="stat"><div class="v">${dec(act, 1)} kg</div><div class="l">Poids actuel</div></div>
      <div class="stat"><div class="v" style="color:var(--vert)">${gagne >= 0 ? "+" : ""}${dec(gagne, 1)} kg</div><div class="l">Pris depuis le début</div></div>
      <div class="stat"><div class="v">${dec(reste, 1)} kg</div><div class="l">Encore à prendre</div></div>
      <div class="stat"><div class="v">${dec(imc, 1)}</div><div class="l">IMC (normal : 18,5 à 25)</div></div>
    </div>
    <div class="carte">
      <h2>Courbe de poids</h2>${graphPoids()}
      ${reste > 0 ? `<p class="petit">À ce rythme (${dec(rythmeCalc, 2)} kg/sem.), objectif vers <b>${arrivee.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}</b>.</p>` : `<p><b>Objectif atteint 🎉</b> Parle avec ton médecin de la suite (stabilisation).</p>`}
      <div class="barre" style="margin-top:8px"><div style="width:${Math.max(0, Math.min(100, (gagne / (p.poidsCible - depart)) * 100))}%"></div></div>
    </div>
    ${conseilAjustement()}
    <div class="carte">
      <h2>Calories des 7 derniers jours</h2>${graphSemaine()}
      <p class="petit">Ligne pointillée : ton objectif (${nf(cibleKcal())} kcal). En vert : objectif atteint.</p>
    </div>
    <div class="carte">
      <h2>Historique des pesées</h2>
      ${pesees.map((x) => `<div class="entree"><div class="nom">${dateDeCle(x.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}</div><span class="kcal">${dec(x.kg, 1)} kg</span><button class="x" data-suppr-pesee="${x.date}" aria-label="Supprimer">×</button></div>`).join("") || `<p class="vide">Aucune pesée.</p>`}
    </div>`;
}

function lierProgres() {
  $("#peser").onclick = () => {
    const kg = parseFloat($("#pesee").value.replace(",", "."));
    if (!kg || kg < 25 || kg > 250) return toast("Indique un poids valide");
    const k = cleJour();
    S.pesees = S.pesees.filter((x) => x.date !== k);
    S.pesees.push({ date: k, kg });
    sauver(); rendre(); toast("Pesée enregistrée");
  };
  $$("[data-suppr-pesee]").forEach((b) => b.onclick = () => {
    if (S.pesees.length <= 1) return toast("Garde au moins une pesée");
    S.pesees = S.pesees.filter((x) => x.date !== b.dataset.supprPesee);
    sauver(); rendre();
  });
  const aj = $("#ajuster");
  if (aj) aj.onclick = () => {
    const delta = +aj.dataset.delta;
    if (S.profil.cibleManuelle) S.profil.cibleManuelle += delta;
    else S.profil.surplus += delta;
    sauver(); rendre(); toast(`Nouvel objectif : ${nf(cibleKcal())} kcal`);
  };
}

/* =========================================================
   Rappels et notifications
   ========================================================= */
function rappelsEau() {
  if (!S.eau.actif) return [];
  const l = [];
  for (let m = minutes(S.eau.debut); m <= minutes(S.eau.fin); m += S.eau.intervalle * 60) {
    const h = String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
    l.push({ id: "eau-" + h, heure: h, label: "Boire un verre d'eau", eau: true });
  }
  return l;
}
function tousRappels() { return [...S.rappels.filter((r) => r.actif), ...rappelsEau()]; }

const MESSAGES = {
  "Petit-déjeuner": "C'est l'heure du petit-déjeuner ! Lait entier, pain, œufs ou flocons d'avoine 🍳",
  "Déjeuner": "C'est l'heure de déjeuner. Pense à ajouter un filet d'huile d'olive 🍽️",
  "Dîner": "C'est l'heure du dîner. Une assiette complète : féculents, protéines, légumes 🍲",
};
function messageRappel(r) {
  if (r.eau) return "Petit verre d'eau 💧 (entre les repas, pas juste avant)";
  return MESSAGES[r.label] || `${r.label} : prends ta collation (dattes et amandes, yaourt, smoothie…) 🥜`;
}

async function notifier(titre, corps) {
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) { await reg.showNotification(titre, { body: corps, icon: "icons/icone-192.png", badge: "icons/icone-192.png", tag: titre, vibrate: [200, 100, 200] }); return; }
      new Notification(titre, { body: corps, icon: "icons/icone-192.png" });
      return;
    } catch (e) { /* on tombe sur le toast */ }
  }
  toast(`${titre} — ${corps}`, 6000);
}

function verifierRappels() {
  if (!S.configure) return;
  const k = cleJour(), m = minutes(heureMaintenant());
  const deja = S.notifsEnvoyees[k] || [];
  const aEnvoyer = tousRappels().filter((r) => m >= minutes(r.heure) && m - minutes(r.heure) < 10 && !deja.includes(r.id));
  if (!aEnvoyer.length) return;
  aEnvoyer.forEach((r) => notifier(r.eau ? "💧 Hydratation" : `🍽️ ${r.label}`, messageRappel(r)));
  S.notifsEnvoyees = { [k]: [...deja, ...aEnvoyer.map((r) => r.id)] };
  sauver();
}

function fuseau() { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Tunis"; }
function dateAgenda(k, hhmm, plusMin = 0) {
  const d = dateDeCle(k);
  const [h, m] = hhmm.split(":").map(Number);
  d.setHours(h, m + plusMin, 0, 0);
  const p = (x) => String(x).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}00`;
}
function lienAgenda(r) {
  const k = decalerJour(cleJour(), 1);
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: r.eau ? "💧 Boire un verre d'eau" : `🍽️ ${r.label}`,
    details: messageRappel(r) + "\n\nNote ton repas dans ton assistant nutrition.",
    dates: `${dateAgenda(k, r.heure)}/${dateAgenda(k, r.heure, 10)}`,
    ctz: fuseau(),
    recur: "RRULE:FREQ=DAILY",
  });
  return "https://calendar.google.com/calendar/render?" + params.toString();
}
function fichierICS() {
  const k = decalerJour(cleJour(), 1), tz = fuseau();
  const maintenant = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const echap = (s) => s.replace(/[\\;,]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const ev = tousRappels().map((r) => [
    "BEGIN:VEVENT",
    `UID:${r.id}-${k}@assistant-nutrition`,
    `DTSTAMP:${maintenant}`,
    `DTSTART;TZID=${tz}:${dateAgenda(k, r.heure)}`,
    "DURATION:PT10M",
    "RRULE:FREQ=DAILY",
    `SUMMARY:${echap(r.eau ? "💧 Boire un verre d'eau" : "🍽️ " + r.label)}`,
    `DESCRIPTION:${echap(messageRappel(r))}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${echap(r.label)}`, "TRIGGER:PT0M", "END:VALARM",
    "END:VEVENT",
  ].join("\r\n"));
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Assistant nutrition//FR", "CALSCALE:GREGORIAN", ...ev, "END:VCALENDAR"].join("\r\n");
}
function telecharger(nom, contenu, type) {
  const url = URL.createObjectURL(new Blob([contenu], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nom });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function etatNotifs() {
  if (!("Notification" in window)) return "non disponibles sur ce navigateur";
  return { granted: "activées ✓", denied: "bloquées (à autoriser dans les réglages du téléphone)", default: "pas encore activées" }[Notification.permission];
}

function vueRappels() {
  const tries = [...S.rappels].sort((a, b) => minutes(a.heure) - minutes(b.heure));
  return `
    <header class="haut"><div><h1>Rappels</h1><div class="sous">Pour ne plus sauter de repas</div></div></header>
    <div class="carte">
      <h2>Repas et collations</h2>
      ${tries.map((r) => `<div class="rappel">
        <input type="time" value="${r.heure}" data-r-heure="${r.id}">
        <input value="${esc(r.label)}" data-r-label="${r.id}">
        <label class="interrupteur"><input type="checkbox" ${r.actif ? "checked" : ""} data-r-actif="${r.id}"><span></span></label>
        <button class="x lien" data-r-suppr="${r.id}" aria-label="Supprimer">×</button></div>`).join("")}
      <button class="second plein" id="r-ajout">+ Ajouter un rappel</button>
    </div>
    <div class="carte bleu">
      <div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0">💧 Rappels d'eau</h2>
      <label class="interrupteur"><input type="checkbox" id="eau-actif" ${S.eau.actif ? "checked" : ""}><span></span></label></div>
      <div class="ligne3">
        <div><label>De</label><input type="time" id="eau-debut" value="${S.eau.debut}"></div>
        <div><label>À</label><input type="time" id="eau-fin" value="${S.eau.fin}"></div>
        <div><label>Toutes les</label><select id="eau-int">${[1, 1.5, 2, 3].map((x) => `<option value="${x}" ${S.eau.intervalle == x ? "selected" : ""}>${String(x).replace(".", ",")} h</option>`).join("")}</select></div>
      </div>
      <label>Objectif (verres par jour)</label><input type="number" id="eau-obj" inputmode="numeric" value="${S.profil.eauObjectif}">
    </div>
    <div class="carte orange">
      <h2>📅 Rappels garantis (recommandé)</h2>
      <p class="petit">Une app web ne peut pas sonner quand elle est fermée. Pour des rappels fiables, mets-les dans <b>Google Agenda</b> : chaque lien crée un événement répété tous les jours. Appuie sur chacun puis sur « Enregistrer ».</p>
      <div class="agenda-liste">${tousRappels().filter((r) => !r.eau).sort((a, b) => minutes(a.heure) - minutes(b.heure)).map((r) => `<a href="${lienAgenda(r)}" target="_blank" rel="noopener"><span>${r.heure} · ${esc(r.label)}</span><span>Ajouter ›</span></a>`).join("")}</div>
      <p class="petit">Dans Google Agenda, règle la notification sur « Au moment de l'événement ».</p>
      <button class="second plein" id="ics">Tout télécharger (fichier .ics, eau comprise)</button>
      <p class="petit">Le fichier .ics s'importe depuis un ordinateur : calendar.google.com › Paramètres › Importer.</p>
    </div>
    <div class="carte">
      <h2>🔔 Notifications de l'app</h2>
      <p class="petit">Elles s'affichent quand l'app est ouverte ou en arrière-plan récent. État : <b>${etatNotifs()}</b></p>
      <div class="ligne2"><button id="notif-activer" ${typeof Notification !== "undefined" && Notification.permission === "granted" ? "disabled" : ""}>Activer</button><button class="second" id="notif-test">Tester</button></div>
    </div>`;
}

function lierRappels() {
  const trouver = (id) => S.rappels.find((r) => r.id === id);
  $$("[data-r-heure]").forEach((i) => i.onchange = () => { trouver(i.dataset.rHeure).heure = i.value || "12:00"; sauver(); rendre(); });
  $$("[data-r-label]").forEach((i) => i.onchange = () => { trouver(i.dataset.rLabel).label = i.value.trim() || "Collation"; sauver(); rendre(); });
  $$("[data-r-actif]").forEach((i) => i.onchange = () => { trouver(i.dataset.rActif).actif = i.checked; sauver(); rendre(); });
  $$("[data-r-suppr]").forEach((b) => b.onclick = () => { S.rappels = S.rappels.filter((r) => r.id !== b.dataset.rSuppr); sauver(); rendre(); });
  $("#r-ajout").onclick = () => { S.rappels.push({ id: uid(), heure: "18:00", label: "Collation", actif: true }); sauver(); rendre(); };
  $("#eau-actif").onchange = (e) => { S.eau.actif = e.target.checked; sauver(); rendre(); };
  $("#eau-debut").onchange = (e) => { S.eau.debut = e.target.value || "09:00"; sauver(); };
  $("#eau-fin").onchange = (e) => { S.eau.fin = e.target.value || "21:00"; sauver(); };
  $("#eau-int").onchange = (e) => { S.eau.intervalle = +e.target.value; sauver(); };
  $("#eau-obj").onchange = (e) => { S.profil.eauObjectif = Math.max(1, Math.min(20, +e.target.value || 8)); sauver(); };
  $("#ics").onclick = () => { telecharger("rappels-nutrition.ics", fichierICS(), "text/calendar"); toast("Fichier téléchargé"); };
  $("#notif-activer").onclick = async () => {
    if (!("Notification" in window)) return toast("Notifications non disponibles ici");
    const r = await Notification.requestPermission();
    rendre();
    if (r === "granted") notifier("Notifications activées", "Je te rappellerai de manger 😊");
  };
  $("#notif-test").onclick = () => notifier("🍽️ Test", "Voici à quoi ressemble un rappel.");
}

/* =========================================================
   Réglages
   ========================================================= */
function vueReglages() {
  return `
    <header class="haut"><div><h1>Réglages</h1></div></header>
    <div class="carte">
      <h2>Mon profil</h2>
      ${champsProfil(S.profil)}
      <label>Objectif donné par ton médecin (kcal/jour, facultatif)</label>
      <input id="f-manuelle" type="number" inputmode="numeric" placeholder="Laisse vide pour le calcul automatique" value="${S.profil.cibleManuelle || ""}">
      <div class="espace"></div>
      <button class="plein" id="f-enreg">Enregistrer</button>
      <div class="carte bleu" style="margin-bottom:0">
        <p class="petit">Métabolisme de base : <b>${nf(metabolismeBase())} kcal</b> (formule Mifflin-St Jeor)<br>
        Besoin pour garder ton poids : <b>${nf(besoinEntretien())} kcal</b><br>
        Objectif pour prendre du poids : <b>${nf(cibleKcal())} kcal</b>${S.profil.cibleManuelle ? " (fixé par toi)" : ` (+${S.profil.surplus})`}<br>
        Protéines : <b>${cibleProt()} g/jour</b> (1,6 g par kg)</p>
      </div>
    </div>
    <div class="carte">
      <h2>Analyse photo (IA gratuite)</h2>
      <p class="petit">${S.gemini.cle ? `Clé enregistrée ✓${S.gemini.modele ? ` · modèle utilisé : ${esc(S.gemini.modele)}` : ""}` : "Pas encore de clé."}</p>
      <div class="ligne2"><button class="second" id="ia-cle">${S.gemini.cle ? "Changer la clé" : "Ajouter une clé"}</button>
      ${S.gemini.cle ? `<button class="danger" id="ia-oublier">Supprimer la clé</button>` : ""}</div>
    </div>
    <div class="carte">
      <h2>Mes données</h2>
      <p class="petit">Tout est enregistré sur ce téléphone uniquement. Fais une sauvegarde de temps en temps (par exemple sur ton Drive).</p>
      <div class="ligne2"><button class="second" id="export">Sauvegarder</button><button class="second" id="import">Restaurer</button></div>
      <input type="file" id="import-fichier" accept="application/json,.json" hidden>
      <div class="espace"></div>
      <button class="danger plein" id="reset">Tout effacer</button>
    </div>
    <p class="petit centre">Cet assistant aide au suivi ; il ne remplace pas l'avis de ton médecin ou d'un·e diététicien·ne.<br>Si tu as un malaise, des vertiges forts ou une crise qui ne passe pas, contacte un médecin.</p>`;
}

function lierReglages() {
  $("#f-enreg").onclick = () => {
    lireProfil();
    const man = parseFloat($("#f-manuelle").value);
    S.profil.cibleManuelle = man > 800 ? Math.round(man) : null;
    sauver(); rendre(); toast(`Objectif : ${nf(cibleKcal())} kcal par jour`);
  };
  $("#ia-cle").onclick = demanderCle;
  const oub = $("#ia-oublier");
  if (oub) oub.onclick = () => { S.gemini = { cle: "", modeles: [], modele: "" }; sauver(); rendre(); toast("Clé supprimée"); };
  $("#export").onclick = () => {
    const copie = { ...S, gemini: { cle: "", modeles: [], modele: "" } };
    telecharger(`sauvegarde-nutrition-${cleJour()}.json`, JSON.stringify(copie, null, 1), "application/json");
  };
  $("#import").onclick = () => $("#import-fichier").click();
  $("#import-fichier").onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const d = JSON.parse(await f.text());
      if (!d.profil || !d.journal) throw new Error();
      const cle = S.gemini;
      localStorage.setItem(CLE_STOCKAGE, JSON.stringify({ ...d, gemini: cle }));
      S = charger(); rendre(); toast("Données restaurées ✓");
    } catch (err) { toast("Fichier de sauvegarde invalide"); }
  };
  $("#reset").onclick = () => {
    if (!confirm("Effacer toutes tes données (repas, pesées, réglages) ? Cette action est définitive.")) return;
    localStorage.removeItem(CLE_STOCKAGE); S = charger(); vue = "jour"; rendre();
  };
}

/* =========================================================
   Installation (PWA) et démarrage
   ========================================================= */
let invitationInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); invitationInstall = e; majBoutonInstaller(); });
window.addEventListener("appinstalled", () => { invitationInstall = null; majBoutonInstaller(); toast("App installée ✓"); });
function majBoutonInstaller() {
  const b = $("#installer");
  if (!b) return;
  b.hidden = !invitationInstall;
  b.onclick = async () => { if (!invitationInstall) return; invitationInstall.prompt(); await invitationInstall.userChoice; invitationInstall = null; majBoutonInstaller(); };
}

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    if (jourVu > cleJour() || (vue === "jour" && jourVu !== cleJour() && Date.now() - (window._dernierRendu || 0) > 36e5)) jourVu = cleJour();
    verifierRappels();
    if (vue === "jour") rendre();
  }
});
setInterval(verifierRappels, 30000);

rendre();
window._dernierRendu = Date.now();
verifierRappels();
$$("nav.bas button").forEach((b) => b.classList.toggle("actif", b.dataset.vue === vue));
