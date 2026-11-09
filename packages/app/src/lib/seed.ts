import "server-only";
import * as repo from "./repo";
import { CONSENT_TEXT, CONSENT_VERSION } from "./options";
import { localInputToDate, localDateKeyOffset } from "./time";

// Made-up people and plans for trying the whole flow locally (Setup → Load sample data).
// Phone numbers use the 555-01xx range, which is reserved for fiction.

type SamplePerson = Omit<repo.PersonInput, "consent_text" | "source" | "city"> & { city?: string };

const PEOPLE: SamplePerson[] = [
  { first_name: "Maya", phone: "+16045550101", neighborhood: "Kitsilano", interests: ["Running", "Coffee walks", "Book club"], availability: ["Weekday evenings", "Weekend mornings"], formats: ["Small groups", "Clubs I can join"], about: "Want a running group that grabs coffee after, not a race. Slow pace is fine." },
  { first_name: "Sam", phone: "+16045550102", neighborhood: "Mount Pleasant", interests: ["Board games", "Trivia", "Comedy"], availability: ["Weekday evenings", "Weekend evenings"], formats: ["Small groups", "Bigger events"], about: "Moved here for work last year. Big board game nerd, Catan and anything co-op." },
  { first_name: "Alex", phone: "+16045550103", neighborhood: "Commercial Drive", interests: ["Climbing", "Hiking", "Photography"], availability: ["Weekend mornings", "Weekend afternoons"], formats: ["Small groups"], about: "Getting back into bouldering after a shoulder injury. Would love a regular climbing crew." },
  { first_name: "Priya", phone: "+16045550104", neighborhood: "Yaletown", interests: ["Cooking & dinners", "Live music", "Language exchange"], availability: ["Weekday evenings"], formats: ["Small groups", "One-on-one"], about: "I host dinners but want to meet people who cook. Learning Spanish too." },
  { first_name: "Jordan", phone: "+16045550105", neighborhood: "Kitsilano", interests: ["Running", "Cycling", "Swimming"], availability: ["Weekday mornings", "Weekend mornings"], formats: ["Clubs I can join", "Bigger events"], about: "Training for a half marathon. Happy to run with anyone at any pace on easy days." },
  { first_name: "Lena", phone: "+16045550106", neighborhood: "Main Street", interests: ["Art & making", "Film", "Writing"], availability: ["Weekend afternoons", "Weekday evenings"], formats: ["Small groups"], about: "Ceramics, zines, weird films. Looking for a creative crew to make things with." },
  { first_name: "Marcus", phone: "+16045550107", neighborhood: "Burnaby", interests: ["Tech & startups", "Pickleball", "Board games"], availability: ["Weekday evenings", "Weekend afternoons"], formats: ["Bigger events", "Small groups"], about: "Engineer, building a side project. Want founder friends and someone to play pickleball with." },
  { first_name: "Hana", phone: "+16045550108", neighborhood: "West End", interests: ["Yoga", "Coffee walks", "Book club"], availability: ["Weekend mornings"], formats: ["One-on-one", "Small groups"], about: "Quiet mornings, long walks, good books. Not into loud bars." },
  { first_name: "Diego", phone: "+16045550109", neighborhood: "East Van", interests: ["Volleyball", "Dance", "Live music"], availability: ["Weekend afternoons", "Weekend evenings"], formats: ["Bigger events", "Clubs I can join"], about: "Beach volleyball all summer, salsa in winter. Always down to meet people." },
  { first_name: "Chloe", phone: "+16045550110", neighborhood: "UBC", interests: ["Hiking", "Running", "Volunteering"], availability: ["Weekend mornings", "Weekday afternoons"], formats: ["Small groups", "Clubs I can join"], about: "Grad student. Want to get off campus and meet people who aren't in my lab." },
  { first_name: "Theo", phone: "+16045550111", neighborhood: "North Vancouver", interests: ["Hiking", "Climbing", "Cycling"], availability: ["Weekend mornings"], formats: ["Small groups"], about: "Grouse Grind regular. Looking for people to do bigger hikes with on weekends." },
  { first_name: "Aisha", phone: "+16045550112", neighborhood: "Richmond", interests: ["Board games", "Cooking & dinners", "Trivia"], availability: ["Weekday evenings", "Weekend evenings"], formats: ["Small groups"], about: "Competitive at trivia, chill at everything else. I bring snacks." },
  { first_name: "Noor", phone: "+14165550113", city: "Toronto", neighborhood: "Leslieville", interests: ["Board games", "Running", "Film"], availability: ["Weekday evenings", "Weekend mornings", "Weekend evenings"], formats: ["Small groups"], about: "New-ish to Toronto. Love co-op board games and a slow Sunday run." },
  { first_name: "Ben", phone: "+14165550114", city: "Toronto", neighborhood: "The Annex", interests: ["Board games", "Trivia", "Live music"], availability: ["Weekday evenings", "Weekend evenings"], formats: ["Small groups", "Bigger events"], about: "Trivia captain looking for a team. Also always up for a games night." },
];

export async function seedSampleData() {
  let people = 0;
  for (const p of PEOPLE) {
    const exists = await repo.getPersonByPhone(p.phone);
    if (exists) continue;
    await repo.upsertPerson({ ...p, city: p.city ?? "Vancouver", consent_text: `${CONSENT_VERSION}: ${CONSENT_TEXT}`, source: "sample" });
    people++;
  }

  const VAN = "America/Vancouver";
  const TOR = "America/Toronto";
  const at = (daysFromNow: number, hhmm: string, tz = VAN) =>
    localInputToDate(`${localDateKeyOffset(daysFromNow)}T${hhmm}`, tz)!;
  const events: repo.EventInput[] = [
    {
      title: "Seawall 5k + coffee",
      description: "Easy 5k along the seawall at conversation pace, then coffee at the beach kiosk. Usually 10 to 15 people, lots of first-timers.",
      tags: ["Running", "Coffee walks"],
      starts_at: at(2, "18:30"), ends_at: at(2, "20:00"),
      venue_name: "Kits Beach", address: "1499 Arbutus St", city: "Vancouver", neighborhood: "Kitsilano", timezone: VAN, meet_point: "By the lifeguard tower",
      capacity: 20, newcomer_spots: 6, who_its_for: "Anyone who runs a bit and wants friends who do too. All paces, nobody gets dropped.", cost: "Free",
      host_name: "Kits Run Social", host_phone: null, host_email: null,
    },
    {
      title: "Co-op board games night",
      description: "Pandemic, Spirit Island, The Crew. Tables of 4, we teach every game. Snacks provided.",
      tags: ["Board games"],
      starts_at: at(1, "19:00"), ends_at: at(1, "22:00"),
      venue_name: "The Games Room", address: "2615 Main St", city: "Vancouver", neighborhood: "Mount Pleasant", timezone: VAN, meet_point: "Ask for the overlap table",
      capacity: 16, newcomer_spots: 4, who_its_for: "People who like cooperative games and talking more than winning.", cost: "$8 table fee",
      host_name: "Sam R.", host_phone: null, host_email: null,
    },
    {
      title: "Weekend bouldering crew",
      description: "Two hours of bouldering, mixed levels. We rotate problems and spot each other, then lunch.",
      tags: ["Climbing"],
      starts_at: at(4, "10:00"), ends_at: at(4, "12:30"),
      venue_name: "Hive Vancouver", address: "520 Industrial Ave", city: "Vancouver", neighborhood: "East Van", timezone: VAN, meet_point: "Front desk",
      capacity: 10, newcomer_spots: 4, who_its_for: "Beginners to V4ish. Good for people getting back into it.", cost: "Day pass",
      host_name: "Alex P.", host_phone: null, host_email: null,
    },
    {
      title: "Trivia and board games night",
      description: "Pub trivia for the first hour, then games. Teams of 4, we mix people up.",
      tags: ["Board games", "Trivia"],
      starts_at: at(3, "19:30", TOR), ends_at: at(3, "22:30", TOR),
      venue_name: "Snakes & Lattes", address: "600 Bloor St W", city: "Toronto", neighborhood: "The Annex", timezone: TOR, meet_point: "Front counter",
      capacity: 24, newcomer_spots: 6, who_its_for: "Anyone who likes a friendly quiz and a game after.", cost: "$10 cover",
      host_name: "Toronto Games Club", host_phone: null, host_email: null,
    },
  ];
  let created = 0;
  const existing = await repo.listEvents();
  for (const e of events) {
    if (existing.some((x) => x.title === e.title && x.starts_at > new Date())) continue;
    await repo.createEvent(e, "live", "sample");
    created++;
  }
  return { people, events: created };
}
