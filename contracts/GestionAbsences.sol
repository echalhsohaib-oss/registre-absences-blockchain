// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Registre infalsifiable des absences
contract GestionAbsences {
    enum Role { Aucun, Admin, Enseignant, Etudiant }
    enum Statut { Enregistree, EnAttente, Justifiee, Rejetee, Annulee }

    struct Utilisateur { Role role; bool actif; string matricule; } // jamais le nom
    struct Absence {
        address etudiant;
        address enseignant;
        string module;
        uint32 date;        // AAAAMMJJ
        uint8 creneau;      // 1 à 4
        uint8 heures;
        Statut statut;
        bytes32 justificatif; // SHA-256 du document
        string motifAnnulation;
    }

    address public immutable proprietaire;
    uint16 public seuilHeures = 10;
    Absence[] private registre;
    mapping(address => Utilisateur) public utilisateurs;
    mapping(address => uint256[]) private parEtudiant;
    mapping(address => uint256) public heuresNonJustifiees;
    mapping(bytes32 => bool) private dejaSaisie;

    event UtilisateurDefini(address indexed compte, Role role, bool actif);
    event AbsenceEnregistree(uint256 indexed id, address indexed etudiant, address indexed auteur);
    event StatutModifie(uint256 indexed id, Statut statut, address indexed auteur);
    event SeuilAtteint(address indexed etudiant, uint256 heures);

    error NonAutorise();
    error DonneeInvalide();
    error AbsenceDupliquee();
    error TransitionInterdite();

    modifier seulement(Role r) {
        if (utilisateurs[msg.sender].role != r || !utilisateurs[msg.sender].actif) revert NonAutorise();
        _;
    }

    constructor() {
        proprietaire = msg.sender;
        utilisateurs[msg.sender] = Utilisateur(Role.Admin, true, "DIRECTION");
    }

    function definirUtilisateur(address compte, Role role, bool actif, string calldata ref)
        external seulement(Role.Admin)
    {
        if (compte == address(0) || compte == proprietaire || role == Role.Aucun) revert DonneeInvalide();
        Role ancien = utilisateurs[compte].role;
        if (ancien != Role.Aucun && ancien != role) revert TransitionInterdite();
        // seul le propriétaire gère les administrateurs
        if (role == Role.Admin && msg.sender != proprietaire) revert NonAutorise();
        utilisateurs[compte] = Utilisateur(role, actif, ref);
        emit UtilisateurDefini(compte, role, actif);
    }

    function definirSeuil(uint16 heures) external seulement(Role.Admin) {
        if (heures == 0) revert DonneeInvalide();
        seuilHeures = heures;
    }

    /// Feuille d'appel : plusieurs absents en une seule transaction
    function enregistrerAppel(
        address[] calldata absents, string calldata module, uint32 date, uint8 creneau, uint8 heures
    ) external seulement(Role.Enseignant) {
        if (absents.length == 0 || absents.length > 100 || bytes(module).length == 0 ||
            date < 20000101 || creneau < 1 || creneau > 4 || heures < 1 || heures > 4) revert DonneeInvalide();
        for (uint256 i; i < absents.length; i++) {
            address e = absents[i];
            if (utilisateurs[e].role != Role.Etudiant || !utilisateurs[e].actif) revert DonneeInvalide();
            bytes32 cle = keccak256(abi.encode(e, date, creneau));
            if (dejaSaisie[cle]) revert AbsenceDupliquee();
            dejaSaisie[cle] = true;
            uint256 id = registre.length;
            registre.push(Absence(e, msg.sender, module, date, creneau, heures, Statut.Enregistree, bytes32(0), ""));
            parEtudiant[e].push(id);
            heuresNonJustifiees[e] += heures;
            emit AbsenceEnregistree(id, e, msg.sender);
            if (heuresNonJustifiees[e] >= seuilHeures) emit SeuilAtteint(e, heuresNonJustifiees[e]);
        }
    }

    function soumettreJustificatif(uint256 id, bytes32 empreinte) external seulement(Role.Etudiant) {
        Absence storage a = registre[id];
        if (a.etudiant != msg.sender) revert NonAutorise();
        if (empreinte == bytes32(0)) revert DonneeInvalide();
        if (a.statut != Statut.Enregistree && a.statut != Statut.Rejetee) revert TransitionInterdite();
        a.justificatif = empreinte;
        a.statut = Statut.EnAttente;
        emit StatutModifie(id, a.statut, msg.sender);
    }

    function examinerJustificatif(uint256 id, bool accepte) external seulement(Role.Admin) {
        Absence storage a = registre[id];
        if (a.statut != Statut.EnAttente) revert TransitionInterdite();
        a.statut = accepte ? Statut.Justifiee : Statut.Rejetee;
        if (accepte) heuresNonJustifiees[a.etudiant] -= a.heures;
        emit StatutModifie(id, a.statut, msg.sender);
    }

    /// Aucune suppression : une erreur est annulée, avec motif, et reste visible
    function annuler(uint256 id, string calldata motif) external {
        Absence storage a = registre[id];
        Utilisateur storage u = utilisateurs[msg.sender];
        bool autorise = u.actif && (u.role == Role.Admin ||
            (u.role == Role.Enseignant && a.enseignant == msg.sender));
        if (!autorise) revert NonAutorise();
        if (a.statut == Statut.Annulee) revert TransitionInterdite();
        if (bytes(motif).length == 0) revert DonneeInvalide();
        if (a.statut != Statut.Justifiee) heuresNonJustifiees[a.etudiant] -= a.heures;
        a.statut = Statut.Annulee;
        a.motifAnnulation = motif;
        dejaSaisie[keccak256(abi.encode(a.etudiant, a.date, a.creneau))] = false;
        emit StatutModifie(id, a.statut, msg.sender);
    }

    function total() external view returns (uint256) { return registre.length; }
    function absence(uint256 id) external view returns (Absence memory) { return registre[id]; }
    function idsEtudiant(address e) external view returns (uint256[] memory) { return parEtudiant[e]; }
}
