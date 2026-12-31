// Run by test/database.test.ts in several processes that open the same new databases at the same moment.
import { History } from "../src/history.ts";
import { Store } from "../src/store.ts";

const [dataDir, at] = process.argv.slice(2);
while (Date.now() < Number(at));
new Store(dataDir!).close();
new History(dataDir!, 90).close();
