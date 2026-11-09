// Choices shown on the forms. Edit freely: matching reads whatever is here.

export const INTERESTS = [
  "Running",
  "Hiking",
  "Climbing",
  "Cycling",
  "Pickleball",
  "Volleyball",
  "Yoga",
  "Gym",
  "Swimming",
  "Dance",
  "Board games",
  "Trivia",
  "Book club",
  "Writing",
  "Cooking & dinners",
  "Coffee walks",
  "Live music",
  "Comedy",
  "Film",
  "Art & making",
  "Photography",
  "Tech & startups",
  "Language exchange",
  "Volunteering",
];

/** Suggestions only: people can type any city. Matching compares cities, so pick the nearest big one. */
export const CITIES = [
  "Vancouver",
  "Victoria",
  "Calgary",
  "Edmonton",
  "Toronto",
  "Ottawa",
  "Montreal",
  "Seattle",
  "Portland",
  "San Francisco",
  "Los Angeles",
  "Chicago",
  "Austin",
  "New York",
  "London",
  "Berlin",
  "Singapore",
  "Sydney",
];

/** Time zones offered when posting a plan. The host's own zone is picked automatically. */
export const TIMEZONES = [
  { value: "America/Vancouver", label: "Pacific (Vancouver, Seattle, LA)" },
  { value: "America/Edmonton", label: "Mountain (Calgary, Edmonton, Denver)" },
  { value: "America/Winnipeg", label: "Central (Winnipeg, Chicago, Austin)" },
  { value: "America/Toronto", label: "Eastern (Toronto, Montreal, New York)" },
  { value: "America/Halifax", label: "Atlantic (Halifax)" },
  { value: "Europe/London", label: "UK and Ireland" },
  { value: "Europe/Paris", label: "Central Europe (Paris, Berlin, Madrid)" },
  { value: "Asia/Kolkata", label: "India" },
  { value: "Asia/Singapore", label: "Singapore and Hong Kong" },
  { value: "Asia/Tokyo", label: "Japan and Korea" },
  { value: "Australia/Sydney", label: "Sydney and Melbourne" },
];

export const AVAILABILITY = [
  "Weekday mornings",
  "Weekday afternoons",
  "Weekday evenings",
  "Weekend mornings",
  "Weekend afternoons",
  "Weekend evenings",
];

export const FORMATS = ["One-on-one", "Small groups", "Bigger events", "Clubs I can join"];

export const DECLINE_REASONS = [
  { value: "time", label: "The time doesn't work" },
  { value: "not_my_thing", label: "Not really my thing" },
  { value: "too_far", label: "Too far" },
  { value: "busy", label: "Just busy this week" },
];

/** Stored with every sign-up as proof of consent. Change the version if you change the words. */
export const CONSENT_TEXT =
  "Yes, text me plans that fit me. overlap sends a few texts a week at most. Msg & data rates may apply. Reply STOP to stop, HELP for help.";
export const CONSENT_VERSION = "v1";

export const HOST_CONSENT_TEXT =
  "Text me about this plan (who's coming, reminders). Msg & data rates may apply. Reply STOP to stop.";
