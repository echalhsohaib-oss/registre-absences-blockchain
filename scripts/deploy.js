const fs = require("fs");
const { ethers, artifacts } = require("hardhat");

async function main() {
  const [, prof, e1, e2] = await ethers.getSigners();
  const c = await (await ethers.getContractFactory("GestionAbsences")).deploy();
  await c.waitForDeployment();
  const comptes = [[prof, 2, "ENS-01"], [e1, 3, "ETU-001"], [e2, 3, "ETU-002"]];
  for (const [s, role, ref] of comptes) await (await c.definirUtilisateur(s.address, role, true, ref)).wait();
  const { abi } = await artifacts.readArtifact("GestionAbsences");
  fs.writeFileSync("frontend/src/deployment.json", JSON.stringify({ address: await c.getAddress(), abi }));
  console.log("Contrat déployé :", await c.getAddress());
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
