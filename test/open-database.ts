// Run by test/database.test.ts in several processes that open the same new databases at the same moment.
import { openDataDir } from "../src/data.ts";
import { History } from "../src/history.ts";
import { Store } from "../src/store.ts";

const [dataDir, at] = process.argv.slice(2);
while (Date.now() < Number(at));
const folder = openDataDir(dataDir!);
new Store(folder).close();
new History(folder, 90).close();
