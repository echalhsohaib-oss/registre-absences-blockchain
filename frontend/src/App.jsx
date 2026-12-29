import { useState } from "react";
import { JsonRpcProvider, Contract, isAddress } from "ethers";
import dep from "./deployment.json";

const ROLES = ["Non inscrit", "Administration", "Enseignant", "Étudiant"];
const STATUTS = ["Non justifiée", "En attente", "Justifiée", "Rejetée", "Annulée"];
const court = (a) => a.slice(0, 6) + "…" + a.slice(-4);
const jour = (d) => String(d).replace(/(\d{4})(\d\d)(\d\d)/, "$3/$2/$1");
const sha256 = async (f) => "0x" + [...new Uint8Array(await crypto.subtle.digest("SHA-256", await f.arrayBuffer()))]
  .map((b) => b.toString(16).padStart(2, "0")).join("");
const champs = (e) => { e.preventDefault(); return Object.fromEntries(new FormData(e.target)); };

export default function App() {
  const [s, setS] = useState(null);        // session
  const [rows, setRows] = useState([]);
  const [users, setUsers] = useState([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [filtre, setFiltre] = useState("");

  async function charger(c, moi, role) {
    const ev = await c.queryFilter(c.filters.UtilisateurDefini());
    const comptes = [...new Set(ev.map((e) => e.args.compte))];
    const liste = await Promise.all(comptes.map(async (a) => ({ a, ...(await c.utilisateurs(a)).toObject() })));
    const ids = role === 3 ? [...(await c.idsEtudiant(moi))] : [...Array(Number(await c.total())).keys()];
    let abs = await Promise.all(ids.map(async (id) => ({ id: Number(id), ...(await c.absence(id)).toObject() })));
    if (role === 2) abs = abs.filter((a) => a.enseignant === moi);
    setUsers(liste);
    setRows(abs.reverse());
    const seuil = Number(await c.seuilHeures());
    setS((x) => ({ ...x, seuil }));
  }

  async function connecter(numero) {
    try {
      const p = new JsonRpcProvider("http://127.0.0.1:8545", 31337, { staticNetwork: true, cacheTimeout: -1 });
      const code = await p.getCode(dep.address).catch(() => { throw new Error("Blockchain injoignable : lancez npm run node."); });
      if (code === "0x") throw new Error("Contrat introuvable : lancez npm run deploy.");
      const signer = await p.getSigner(numero);
      const c = new Contract(dep.address, dep.abi, signer);
      const moi = await signer.getAddress();
      const u = await c.utilisateurs(moi);
      const role = u.actif ? Number(u.role) : 0;
      setS({ c, moi, role, ref: u.matricule });
      if (role) await charger(c, moi, role);
    } catch (e) { setMsg(e.shortMessage || e.message); }
  }

  async function envoyer(action, ok) {
    setBusy(true); setMsg("Enregistrement en cours…");
    try {
      await (await action()).wait();
      await charger(s.c, s.moi, s.role);
      setMsg(ok);
    } catch (e) {
      const nom = e.revert?.name;
      setMsg({ AbsenceDupliquee: "Cette absence est déjà enregistrée.", NonAutorise: "Action non autorisée pour ce compte.",
        DonneeInvalide: "Vérifiez les données saisies.", TransitionInterdite: "Action impossible dans l’état actuel." }[nom]
        || e.shortMessage || e.message);
    }
    setBusy(false);
  }

  const ref = (a) => users.find((u) => u.a === a)?.matricule || court(a);
  const etudiants = users.filter((u) => Number(u.role) === 3);
  const visibles = rows.filter((r) => `${ref(r.etudiant)} ${r.module} ${STATUTS[r.statut]}`.toLowerCase().includes(filtre.toLowerCase()));
  const somme = (l) => l.reduce((t, r) => t + Number(r.heures), 0);
  const dues = (l) => somme(l.filter((r) => [0, 1, 3].includes(Number(r.statut))));

  function appel(e) {
    const f = champs(e);
    const absents = new FormData(e.target).getAll("absent");
    if (!absents.length) return setMsg("Cochez au moins un étudiant absent.");
    envoyer(() => s.c.enregistrerAppel(absents, f.module.trim(), Number(f.date.replaceAll("-", "")), f.creneau, f.heures),
      "Appel enregistré sur la blockchain.");
  }
  function inscrire(e) {
    const f = champs(e);
    if (!isAddress(f.compte)) return setMsg("Adresse Ethereum invalide.");
    envoyer(() => s.c.definirUtilisateur(f.compte, f.role, f.actif === "1", f.ref.trim()), "Compte mis à jour.");
  }
  async function justifier(id, file) {
    if (!file) return;
    const h = await sha256(file);
    envoyer(() => s.c.soumettreJustificatif(id, h), "Justificatif envoyé pour examen.");
  }
  async function verifier(r, file) {
    if (file) setMsg((await sha256(file)) === r.justificatif ? "Document authentique : empreinte identique." : "Document différent de celui déposé.");
  }
  function exporter() {
    const q = (v) => `"${String(v).replace(/^[=+\-@]/, "'$&").replaceAll('"', '""')}"`;
    const lignes = [["Matricule", "Module", "Date", "Créneau", "Heures", "Statut"],
      ...visibles.map((r) => [ref(r.etudiant), r.module, jour(r.date), r.creneau, r.heures, STATUTS[r.statut]])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + lignes.map((l) => l.map(q).join(";")).join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "absences.csv" }).click();
    URL.revokeObjectURL(url);
  }

  if (!s) return (
    <main className="accueil">
      <h1>Registre des absences</h1>
      <p>Chaque absence est horodatée et conservée. Rien ne s’efface. Choisissez un utilisateur.</p>
      <div className="outils">
        {["Administration", "Enseignant", "Étudiant ETU-001", "Étudiant ETU-002"].map((nom, i) =>
          <button key={nom} onClick={() => connecter(i)}>{nom}</button>)}
      </div>
      {msg && <p role="alert">{msg}</p>}
    </main>
  );

  return (
    <main>
      <header><h1>Registre des absences</h1><span>{ROLES[s.role]} {s.ref} ({court(s.moi)}) <button onClick={() => location.reload()}>Changer d’utilisateur</button></span></header>
      {msg && <p className="message" role="status">{msg}</p>}
      {!s.role && <p>Ce compte n’est pas actif. Demandez son inscription à l’administration.</p>}

      {s.role === 1 && <section>
        <h2>Comptes</h2>
        <form onSubmit={inscrire}>
          <input name="compte" placeholder="Adresse 0x…" required />
          <input name="ref" placeholder="Matricule" required />
          <select name="role"><option value="3">Étudiant</option><option value="2">Enseignant</option><option value="1">Administration</option></select>
          <select name="actif"><option value="1">Actif</option><option value="0">Désactivé</option></select>
          <button disabled={busy}>Enregistrer le compte</button>
        </form>
        <form onSubmit={(e) => { const f = champs(e); envoyer(() => s.c.definirSeuil(f.seuil), "Seuil modifié."); }}>
          <label>Seuil d’alerte (heures) <input name="seuil" type="number" min="1" max="500" defaultValue={s.seuil} /></label>
          <button disabled={busy}>Modifier le seuil</button>
        </form>
        <ul>{etudiants.map((u) => { const h = dues(rows.filter((r) => r.etudiant === u.a)); return (
          <li key={u.a} className={h >= s.seuil ? "alerte" : ""}>{u.matricule} : {h} h non justifiées</li>); })}</ul>
      </section>}

      {s.role === 2 && <section>
        <h2>Feuille d’appel</h2>
        <form onSubmit={appel}>
          <input name="module" placeholder="Module" required />
          <input name="date" type="date" required />
          <select name="creneau">{[1, 2, 3, 4].map((n) => <option key={n} value={n}>Séance {n}</option>)}</select>
          <select name="heures">{[2, 1, 3, 4].map((n) => <option key={n} value={n}>{n} h</option>)}</select>
          <fieldset><legend>Étudiants absents</legend>
            {etudiants.filter((u) => u.actif).map((u) => <label key={u.a}><input type="checkbox" name="absent" value={u.a} /> {u.matricule}</label>)}
          </fieldset>
          <button disabled={busy}>Enregistrer l’appel</button>
        </form>
      </section>}

      {s.role > 0 && <section>
        <h2>{s.role === 3 ? "Mon historique" : "Historique"}</h2>
       <div className="stats">
  <div><b>{somme(rows.filter((r) => Number(r.statut) !== 4))} h</b>Total des absences</div>
  <div className={s.role === 3 && dues(rows) >= s.seuil ? "alerte" : ""}><b>{dues(rows)} h</b>Non justifiées</div>
  <div><b>{rows.filter((r) => Number(r.statut) === 1).length}</b>En attente</div>
  <div><b>{rows.filter((r) => Number(r.statut) === 2).length}</b>Justifiées</div>
</div>
        <div className="outils">
          <input placeholder="Filtrer par matricule, module ou statut" value={filtre} onChange={(e) => setFiltre(e.target.value)} />
          <button onClick={exporter}>Exporter en CSV</button>
        </div>
        <div className="table"><table>
          <thead><tr>{["Étudiant", "Module", "Date", "Durée", "Statut", "Actions"].map((t) => <th key={t}>{t}</th>)}</tr></thead>
          <tbody>{visibles.map((r) => { const st = Number(r.statut); return (
            <tr key={r.id} className={"s" + st}>
              <td>{ref(r.etudiant)}</td><td>{r.module}</td><td>{jour(r.date)}, séance {String(r.creneau)}</td><td>{String(r.heures)} h</td>
              <td>{STATUTS[st]}{st === 4 && <small>{r.motifAnnulation}</small>}</td>
              <td>
                {s.role === 3 && (st === 0 || st === 3) && <label>Joindre un justificatif <input type="file" disabled={busy} onChange={(e) => justifier(r.id, e.target.files[0])} /></label>}
                {s.role === 1 && st > 0 && st < 4 && <label>Vérifier un document <input type="file" onChange={(e) => verifier(r, e.target.files[0])} /></label>}
                {s.role === 1 && st === 1 && <>
                  <button disabled={busy} onClick={() => envoyer(() => s.c.examinerJustificatif(r.id, true), "Justificatif accepté.")}>Accepter</button>
                  <button disabled={busy} onClick={() => envoyer(() => s.c.examinerJustificatif(r.id, false), "Justificatif rejeté.")}>Rejeter</button></>}
                {s.role !== 3 && st !== 4 && <form onSubmit={(e) => { const f = champs(e); envoyer(() => s.c.annuler(r.id, f.motif), "Absence annulée."); }}>
                  <input name="motif" placeholder="Motif d’annulation" required /><button disabled={busy}>Annuler l’absence</button></form>}
              </td>
            </tr>); })}</tbody>
        </table></div>
        {!visibles.length && <p>Aucune absence à afficher.</p>}
      </section>}
    </main>
  );
}
