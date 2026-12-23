import type { Metadata } from "next";
import { Mark } from "@/components/Mark";
export const metadata: Metadata = { title: "Privacy" };
export default function Privacy() {
  return <div className="shell"><header className="purple top"><Mark /></header><main>
    <h1>Privacy</h1>
    <h2>Your call</h2>
    <p>The voices go directly between the people in the call, encrypted. If a network blocks that, they pass through our relay, which can’t open them.</p>
    <p>For the subtitles, each person’s voice is also sent to our server, which translates it on our own computer or passes it to Google’s Gemini service. We never save the sound.</p>
    <h2>Notes and transcripts</h2>
    <p>We save the written lines only when “Save notes and transcript” is on. Everyone sees that before they join and during the call. When it’s off, the lines are kept in our server’s memory while someone is in the call and are gone shortly after everyone leaves.</p>
    <p>When it’s on, we keep the lines, the names and languages of the people in the call, and the notes. Google’s Gemini service writes the notes from the lines. The people who were in the call can open them, and in a group its members can too. Anyone with a share link can read them until that link is switched off.</p>
    <p>Notes of a call started without an account are removed after 30 days. With an account they stay until you delete them.</p>
    <h2>What Google does with it</h2>
    <p>Google handles the sound and the lines under its Gemini API terms. We use a paid Google account, and Google says it doesn’t use paid requests to improve its products.</p>
    <h2>Your account</h2>
    <p>We store your email, name, language and a scrambled form of your password that we can’t read. For a group: its members, to-do list and terms. If you delete your account, your own calls, your notes and the groups you own go with it. What you said in someone else’s group stays with that group.</p>
    <h2>What else we store</h2>
    <p>For a call link: the name its creator typed and when it was made. For the free minutes: a random number in a cookie, how many seconds were used, and a code made from the internet address, not the address itself. That code is removed within two days. A second cookie keeps you logged in. There are no advertising or tracking cookies.</p>
    <p>If you leave your email for the subscription, we use it to tell you when it opens, and for nothing else.</p>
    <p>We keep a daily backup for seven days, so something you delete can still be in a backup for up to a week.</p>
  </main></div>;
}
