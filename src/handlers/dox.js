// /dox: a prank. "Finds" someone's personal data and reveals it line by line.
// Nothing is looked up and nothing about the target is used except their
// display name. Every value is one that can't belong to a real person: 555-01xx
// phone numbers, IPs from the ranges reserved for documentation, example.com
// addresses, streets in Springfield and card numbers with a wrong check digit.
// Keep it that way when adding more.
import { setTimeout as sleep } from "node:timers/promises";
import { MessageFlags } from "discord.js";
import { isGone } from "../lib/discord.js";
import { onCommand } from "../lib/router.js";

const STEP_MS = 1500;

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const digits = (count) => Array.from({ length: count }, () => between(0, 9)).join("");

const FIRST_NAMES = ["Eustaquio", "Bartholomew", "Gertrudis", "Wenceslao", "Mildred", "Cornelius", "Hermenegilda"];
const LAST_NAMES = ["Pancracio", "Wigglesworth", "Cienfuegos", "Bumblethorpe", "Zapatero", "Picklesby", "Tragabuche"];
const STREETS = ["Fake Street", "Evergreen Terrace", "Spooner Street", "Conch Street", "Elm Street"];
const JOBS = ["Professional duck groomer", "Unpaid Discord mod", "Ice cream taster (fired)", "Minecraft landlord"];
const SEARCHES = [
  "how to get robux free no virus",
  "is it legal to marry a pillow",
  "how to look busy at work",
  "why does my cat judge me",
  "can you fail a personality test",
];
const PASSWORDS = ["password123", "ilovemymom1", "qwerty_final_v2", "contraseña", "minecraft2011"];

// Whether the last digit is the right check digit (every real card's is).
export function passesLuhn(number) {
  const sum = [...number].reverse().reduce((total, digit, i) => {
    const value = Number(digit) * (i % 2 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

export function fakeCardNumber() {
  const number = `4${digits(15)}`;
  // Changing only the last digit always breaks a valid number.
  const broken = passesLuhn(number) ? number.slice(0, 15) + ((Number(number[15]) + 1) % 10) : number;
  return broken.match(/.{4}/g).join(" ");
}

// The [label, value] lines, in the order they are revealed.
export function buildFakeProfile() {
  const first = pick(FIRST_NAMES);
  const last = pick(LAST_NAMES);
  return [
    ["Name", `${first} ${last}`],
    ["Age", String(between(43, 97))],
    ["IP", `${pick(["192.0.2", "198.51.100", "203.0.113"])}.${between(1, 254)}`],
    ["Address", `${between(100, 999)} ${pick(STREETS)}, Springfield`],
    ["Phone", `(555) 555-01${digits(2)}`],
    ["Email", `${first}.${last}${between(1, 99)}@example.com`.toLowerCase()],
    ["Job", pick(JOBS)],
    ["Card", `${fakeCardNumber()}  CVV ${digits(3)}`],
    ["Password", pick(PASSWORDS)],
    ["Last search", pick(SEARCHES)],
  ];
}

// The message after `shown` lines have been revealed.
export function renderDox(target, profile, shown) {
  const filled = Math.round((shown / profile.length) * 10);
  const lines = profile.slice(0, shown).map(([label, value]) => `${`${label}:`.padEnd(13)}${value}`);
  const status = shown < profile.length ? `Searching ${profile[shown][0].toLowerCase()}...` : "Done.";
  return [
    "```",
    `> dox ${target.replaceAll("`", "'")}`,
    `[${"█".repeat(filled)}${"░".repeat(10 - filled)}] ${Math.round((shown / profile.length) * 100)}%`,
    "",
    ...lines,
    status,
    "```",
  ].join("\n");
}

// One at a time per channel: each run edits its message ten times.
const busyChannels = new Set();

export function registerDoxHandler() {
  onCommand("dox", async (interaction) => {
    if (busyChannels.has(interaction.channelId)) {
      await interaction.reply({
        content: "One at a time. Wait for the current one to finish.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const user = interaction.options.getUser("user", true);
    const target = interaction.options.getMember("user")?.displayName ?? user.displayName;
    const profile = buildFakeProfile();
    const message = (shown) => ({ content: renderDox(target, profile, shown), allowedMentions: { parse: [] } });

    busyChannels.add(interaction.channelId);
    try {
      await interaction.reply(message(0));
      for (let shown = 1; shown <= profile.length; shown++) {
        await sleep(STEP_MS);
        await interaction.editReply(message(shown));
      }
    } catch (error) {
      // Someone deleted the message halfway: nothing left to edit.
      if (!isGone(error)) throw error;
    } finally {
      busyChannels.delete(interaction.channelId);
    }
  });
}
