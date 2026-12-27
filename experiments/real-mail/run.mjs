import { mkdirSync } from "node:fs";
import { startRig } from "../../e2e/harness.mjs";

const { MAIL_ADDRESS: address, MAIL_PASSWORD: password, MAIL_SERVER: server = "" } = process.env;
if (!address || !password) throw new Error("Set MAIL_ADDRESS and MAIL_PASSWORD");
const rig = await startRig({ fill: (folder) => mkdirSync(folder, { recursive: true }), env: { MAIL_ADDRESS: "", MAIL_PASSWORD: "" } });
const timed = async (work) => {
  const from = Date.now();
  await work();
  return (Date.now() - from) / 1000;
};
try {
  const refused = await rig.call("mail_connect", { address, password: "not the password", server }).then(() => false, () => true);
  await rig.call("mail_connect", { address, password, server });
  const first = await timed(() => rig.call("mail_read_now"));
  const [box] = await rig.call("mail_boxes");
  const second = await timed(() => rig.call("mail_read_now"));
  const [again] = await rig.call("mail_boxes");
  const { messages } = JSON.parse((await rig.mcp("mail_recent", { since: "2020-01-01 00:00", limit: 200 })).text);
  await rig.call("mail_disconnect", { address });
  const left = (await rig.call("mail_boxes")).length;
  console.log({ wrongPasswordRefused: refused, messages: box.messages, firstSeconds: first, secondSeconds: second, repeated: again.messages - box.messages, mine: messages.filter((m) => m.mine).length, withoutSender: messages.filter((m) => !m.from).length, error: box.error, leftAfterDisconnect: left });
} finally {
  await rig.close();
}
