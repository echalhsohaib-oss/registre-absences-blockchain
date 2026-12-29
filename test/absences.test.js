const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("GestionAbsences", () => {
  let c, admin, prof, etu, autre;
  beforeEach(async () => {
    [admin, prof, etu, autre] = await ethers.getSigners();
    c = await (await ethers.getContractFactory("GestionAbsences")).deploy();
    await c.definirUtilisateur(prof.address, 2, true, "ENS-01");
    await c.definirUtilisateur(etu.address, 3, true, "ETU-001");
  });
  const appel = (s = prof) => c.connect(s).enregistrerAppel([etu.address], "Blockchain", 20261228, 1, 2);

  it("réserve la saisie aux enseignants", async () => {
    await expect(appel(autre)).to.be.revertedWithCustomError(c, "NonAutorise");
  });
  it("refuse les doublons", async () => {
    await appel();
    await expect(appel()).to.be.revertedWithCustomError(c, "AbsenceDupliquee");
  });
  it("gère la justification et le compteur", async () => {
    await appel();
    await c.connect(etu).soumettreJustificatif(0, ethers.id("certificat"));
    await c.examinerJustificatif(0, true);
    expect(await c.heuresNonJustifiees(etu.address)).to.equal(0);
  });
  it("conserve la trace d'une annulation", async () => {
    await appel();
    await c.connect(prof).annuler(0, "Erreur de saisie");
    expect((await c.absence(0)).statut).to.equal(4);
    expect(await c.total()).to.equal(1);
    await appel();
  });
});
