// /dox: a prank. "Finds" someone's personal data and reveals it bit by bit.
// Nothing is looked up and nothing about the target is used except their
// display name. It should look believable, but no value may point to a real
// person: phone numbers are 555-01xx (never assigned), IPs come from the ranges
// reserved for documentation, card numbers have a wrong check digit, and the
// house number, email and password are partly hidden.
// Keep it that way when adding more.
import { setTimeout as sleep } from "node:timers/promises";
import { EmbedBuilder, MessageFlags } from "discord.js";
import { isGone } from "../lib/discord.js";
import { onCommand } from "../lib/router.js";

// Uneven pauses look more like a real search.
const MIN_STEP_MS = 1500;
const MAX_STEP_MS = 3000;

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const between = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
const digits = (count) => Array.from({ length: count }, () => between(0, 9)).join("");

const FIRST_NAMES = ["Daniel", "Carlos", "Andrea", "Kevin", "Sofia", "Miguel", "Laura", "Jason", "Diego", "Emily"];
const LAST_NAMES = ["Ramirez", "Torres", "Miller", "Mendoza", "Carter", "Herrera", "Collins", "Vargas", "Reyes"];
const STREETS = ["Maple Ave", "Oak St", "Cedar Ln", "Washington St", "Lincoln Ave", "Park Rd", "Hillcrest Dr"];
const CITIES = [
  { name: "Houston, TX", areaCode: "713" },
  { name: "Phoenix, AZ", areaCode: "602" },
  { name: "San Antonio, TX", areaCode: "210" },
  { name: "Chicago, IL", areaCode: "312" },
  { name: "Miami, FL", areaCode: "305" },
];
const PROVIDERS = ["Comcast Cable", "AT&T Internet", "Spectrum", "Verizon Fios", "Cox Communications"];
const DEVICES = ["Windows 11, Chrome", "iPhone, Safari", "Android 15, Chrome", "Windows 10, Firefox"];
const PASSWORD_STARTS = ["dra", "sol", "tig", "mar", "sha", "lun", "nic"];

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
  const city = pick(CITIES);
  return [
    ["IP", `${pick(["192.0.2", "198.51.100", "203.0.113"])}.${between(1, 254)}`],
    ["Provider", pick(PROVIDERS)],
    ["Device", pick(DEVICES)],
    ["Name", `${first} ${last}`],
    ["Age", String(between(18, 34))],
    ["Address", `${between(10, 98)}** ${pick(STREETS)}, ${city.name}`],
    ["Phone", `(${city.areaCode}) 555-01${digits(2)}`],
    ["Email", `${first.slice(0, 2).toLowerCase()}*******${between(10, 99)}@${pick(["gmail.com", "outlook.com"])}`],
    ["Password", `${pick(PASSWORD_STARTS)}******${digits(2)}`],
    ["Card", `${fakeCardNumber()}  ${String(between(1, 12)).padStart(2, "0")}/${between(28, 31)}`],
  ];
}

// What the bot says along the way: the text, and the values it "found".
const STEPS = [
  ["🌐 Got the connection", ["IP", "Provider", "Device"]],
  ["👤 Found a name", ["Name", "Age"]],
  ["📍 Found the location", ["Address", "Phone"]],
  ["🔑 Got into an account", ["Email", "Password"]],
  ["💳 Found a card", ["Card"]],
];

// Values go in backticks: their asterisks would turn into bold text otherwise.
const code = (value) => `\`${value}\``;

export function buildProgress(profile) {
  const data = Object.fromEntries(profile);
  return STEPS.map(([text, labels]) => `${text}: ${labels.map((label) => code(data[label])).join(" · ")}`);
}

export function buildDoxEmbed(profile, { userId, name, avatarUrl }) {
  return new EmbedBuilder()
    .setColor(0xed4245)
    .setTitle(name)
    .setDescription(`<@${userId}>`)
    .setThumbnail(avatarUrl)
    .addFields(profile.map(([label, value]) => ({ name: label, value: code(value), inline: true })))
    .setTimestamp();
}

// One at a time per channel, so two runs don't mix their messages.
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
    // The server's own nickname and avatar, if they have one there.
    const target = interaction.options.getMember("user") ?? user;
    const profile = buildFakeProfile();
    const allowedMentions = { parse: [] };
    const progress = [];

    busyChannels.add(interaction.channelId);
    try {
      await interaction.reply({ content: `🔍 Searching for <@${user.id}>...`, allowedMentions });
      for (const content of buildProgress(profile)) {
        await sleep(between(MIN_STEP_MS, MAX_STEP_MS));
        progress.push(await interaction.followUp({ content, allowedMentions }));
      }
      await sleep(between(MIN_STEP_MS, MAX_STEP_MS));
      const embed = buildDoxEmbed(profile, {
        userId: user.id,
        name: target.displayName,
        avatarUrl: target.displayAvatarURL({ size: 512 }),
      });
      // The first message becomes the embed; the rest are deleted below.
      await interaction.editReply({ content: "", embeds: [embed], allowedMentions });
    } catch (error) {
      // The channel or the first message was deleted halfway.
      if (!isGone(error)) throw error;
    } finally {
      await Promise.allSettled(progress.map((message) => interaction.deleteReply(message)));
      busyChannels.delete(interaction.channelId);
    }
  });
}
