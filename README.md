# Registre des absences sur blockchain (Projet 10)

## Lancement (Node.js 20 ou 22)
    npm install
    npm test
    npm run node      # terminal 1
    npm run deploy    # terminal 2
    npm run dev       # terminal 2, puis ouvrir http://localhost:5173

Aucun portefeuille à installer : choisir un utilisateur sur la page d'accueil.
Après un redémarrage du nœud, relancer `npm run deploy` puis actualiser la page.

## Architecture
React + ethers.js → nœud Hardhat local → contrat GestionAbsences (Solidity, Hardhat).

## Cycle de vie d'une absence
Non justifiée → En attente → Justifiée ou Rejetée (nouveau dépôt possible).
Toute absence peut être annulée avec un motif, sans jamais être supprimée.

## Sécurité
- Contrôle d'accès par rôle vérifié dans le contrat, pas seulement dans l'interface.
- Anti-doublon : un étudiant, une date, une séance.
- Justificatifs : seule l'empreinte SHA-256 est inscrite, le fichier reste hors chaîne.

## Limites (à présenter en soutenance)
- Mode démonstration local : le choix de l'utilisateur n'est pas une authentification.
- Les données d'une blockchain sont lisibles par tous : le filtrage par rôle de l'interface
  n'assure pas la confidentialité. Utiliser des matricules pseudonymes, jamais de noms.
- Le document justificatif doit être transmis à l'administration par un canal séparé.
- La lecture une par une convient à une démonstration ; à grande échelle, utiliser un indexeur (The Graph).
- Un enseignant peut saisir pour tout étudiant (pas encore de gestion par groupe).
