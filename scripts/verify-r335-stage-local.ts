import { qualificationDatabase } from "../tests/fixtures/r25-database";
import { readFile,writeFile } from "node:fs/promises";
const {db}=await qualificationDatabase();
try{
 await db.exec(await readFile("benchmarks/r335/stage.generated.sql","utf8"));
 await writeFile("reports/r335-stage-local.json",JSON.stringify({at:new Date().toISOString(),passed:true,scope:"PGlite namespaced all-migration dry run; synthetic Auth, not managed qualification"})+"\n");
 console.log("R335 isolated schema dry run passed");
}finally{await db.close();}
