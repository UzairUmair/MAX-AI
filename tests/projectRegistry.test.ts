import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ProjectRegistry, projectCommand } from "../src/server/projectRegistry";
test("projects require existing explicitly registered folders and exact names",t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"max-project-test-"));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const folder=path.join(dir,"My Project");fs.mkdirSync(folder);const file=path.join(dir,"registry.json");const r=new ProjectRegistry(file);
  const project=r.save("My Project",folder);assert.equal(new ProjectRegistry(file).resolve("my project").id,project.id);
  assert.throws(()=>r.resolve("Project"));assert.throws(()=>r.save("duplicate",folder));assert.throws(()=>r.save("root",path.parse(folder).root));assert.throws(()=>r.save("relative","../x"));
  r.remove(project.id);assert.equal(fs.existsSync(folder),true);assert.equal(r.list().length,0);
});
test("project commands extract only an explicit launch request",()=>{
  assert.equal(projectCommand("open project My App in VS Code"),"My App");
  assert.equal(projectCommand("My App project ko VS Code mein kholo"),"My App");
  assert.equal(projectCommand("how to open a project in VS Code"),null);
});
