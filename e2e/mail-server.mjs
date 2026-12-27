import { createServer } from "node:net";

const HOUR = 3600000;

const stamp = (at) => {
  const [, month, day, year] = at.toUTCString().replace(",", "").split(" ").map((x, i, all) => [all[0], all[2], all[1], all[3]][i]);
  return `${day}-${month}-${year} ${at.toISOString().slice(11, 19)} +0000`;
};

export const letter = ({ id, from, to, subject, text, hoursAgo = 1 }) => {
  const at = new Date(Date.now() - hoursAgo * HOUR);
  return {
    at,
    raw: [`Message-ID: <${id}>`, `Date: ${at.toUTCString()}`, `From: ${from}`, `To: ${to}`, `Subject: ${subject}`, "Content-Type: text/plain; charset=utf-8", "", text, ""].join("\r\n"),
  };
};

export async function startMail({ inbox = [], sent = [] }) {
  const [address, password] = ["rosa@example.com", "made-up"];
  const folders = { INBOX: inbox.map(letter), Sent: sent.map(letter) };
  const commands = [];
  const answer = (socket, state, line) => {
    const [tag, verb, ...rest] = line.split(" ");
    const say = (text) => socket.write(`${text}\r\n`);
    const words = rest.join(" ");
    const name = verb.toUpperCase() === "UID" ? `UID ${rest[0].toUpperCase()}` : verb.toUpperCase();
    commands.push(name);
    if (name === "LOGIN") return say(words.includes(`"${address}" "${password}"`) ? `${tag} OK signed in` : `${tag} NO wrong password`);
    if (name === "LIST") say('* LIST (\\HasNoChildren) "/" "INBOX"\r\n* LIST (\\HasNoChildren \\Sent) "/" "Sent"');
    if (name === "EXAMINE") {
      state.box = folders[words.replaceAll('"', "")];
      say(`* ${state.box.length} EXISTS\r\n* 0 RECENT\r\n* FLAGS (\\Seen)\r\n* OK [UIDVALIDITY 7] ok\r\n* OK [UIDNEXT ${state.box.length + 1}] ok`);
    }
    if (name === "UID SEARCH") {
      const from = Number(/UID (\d+):/.exec(words)?.[1] ?? 1);
      const found = state.box.map((_, i) => i + 1).filter((uid) => uid >= from);
      say(`* SEARCH ${(found.length ? found : state.box.length ? [state.box.length] : []).join(" ")}`);
    }
    if (name === "UID FETCH") {
      for (const uid of rest[1].split(",").map(Number)) {
        const { raw, at } = state.box[uid - 1];
        say(`* ${uid} FETCH (UID ${uid} INTERNALDATE "${stamp(at)}" BODY[]<0> {${Buffer.byteLength(raw)}}\r\n${raw})`);
      }
    }
    say(`${tag} OK done`);
  };
  const server = createServer((socket) => {
    const state = { box: [] };
    let pending = "";
    socket.on("error", () => {});
    socket.write("* OK ready\r\n");
    socket.on("data", (data) => {
      pending += data;
      const lines = pending.split("\r\n");
      pending = lines.pop();
      for (const line of lines) answer(socket, state, line);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    address,
    password,
    server: `127.0.0.1:${server.address().port}`,
    commands,
    deliver: (message) => folders.INBOX.push(letter(message)),
    close: () => server.close(),
  };
}
