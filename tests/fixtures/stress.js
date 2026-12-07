/*
 * The stress project: every limited text at its limit, and names long enough to wrap to two lines.
 * It is used to look for lines that touch and for text that leaves its box. It is built on top of
 * the sample fixture, so the photos and the structure stay the same.
 *
 * The long names carry the letters that reach furthest below a line (ي ج ع ق) and above it (أ ل ط,
 * shadda, tanween), because those are the ones that collide when two lines are set too close.
 *
 * module.exports(sample, limits) -> project (photos still written as "placeholder:<file>")
 */
"use strict";

const FILLER = ["يجمع", "القرآن", "في", "قلوب", "الطلاب", "على", "طريق", "الإتقان", "وأثرٌ", "يبقى", "لأهل", "الجامعة"];
/** TAILS[n] is a word of exactly n characters. */
const TAILS = ["", "و", "في", "على", "قيمٌ", "الحفظ", "القرآن", "الجامعي", "والإتقان", "والطالبات"];

/** Pads text with words until it is exactly `limit` characters long. */
function fit(text, limit) {
  let out = text;
  for (let i = 0; limit - out.length > 10; i += 1) out += " " + FILLER[i % FILLER.length];
  const rest = limit - out.length;
  if (rest < 0) throw new Error("Longer than " + limit + " characters: " + text);
  if (rest === 0) return out;
  out += rest === 1 ? "." : " " + TAILS[rest - 1];
  if (out.length !== limit) throw new Error("fit() missed the limit for: " + text);
  return out;
}

/** A hand-written text that must be exactly `limit` characters long. */
function exact(text, limit) {
  if (text.length !== limit) throw new Error('"' + text + '" is ' + text.length + " characters, expected " + limit);
  return text;
}

const day = (start, end) => ({ start, end: end || "", hijri: "" });
const photo = (file, y) => ({ src: "placeholder:" + file, crop: { x: 0.5, y, zoom: 1 } });

module.exports = function buildStress(sample, limits) {
  const p = JSON.parse(JSON.stringify(sample));
  const COMMON = ["perk-materials-logo", "perk-posts-mention", "perk-closing-mention", "perk-certificate"];

  p.settings.initiativeName = "مبادرة دال القرآنية بجامعة الحسين";
  p.settings.deadline = day("2027-06-10");
  p.settings.year = "2027";

  p.about.headline = "مبادرة دال لتعليم القرآن الكريم وقيمه";
  p.about.lead = "نقرّب طلاب الجامعة من القرآن الكريم حفظًا وفهمًا وعملًا في كل فصل دراسي";
  p.about.description = fit("مبادرة طلابية في جامعة الحسين التقنية، تقرّب الطلاب من القرآن الكريم وقيمه", limits.description);
  p.about.numbers = [
    { value: exact("250,000+", limits.numberValue), label: fit("عضو في مجتمع دال", limits.numberLabel) },
    { value: exact("126,280+", limits.numberValue), label: fit("متابع على إنستغرام", limits.numberLabel) },
    { value: exact("100,300+", limits.numberValue), label: fit("فعالية كبرى", limits.numberLabel) },
    { value: exact("470,000+", limits.numberValue), label: fit("حضور في فعالياتنا", limits.numberLabel) },
  ];
  p.about.asOf = "2027-05";
  p.about.universityText = "جامعة أردنية أُسّست بمبادرة من مؤسسة ولي العهد، وتجمع بين التعليم التطبيقي والمهارات العملية والابتكار في بيئة جامعية نشطة يلتقي فيها الطلاب على العلم والعمل.";

  p.journey.headline = "أثرٌ يمتدّ أبعد من اللقاء ويبقى في قلوب الطلاب";

  const programNames = ["حلقات الحفظ والتلاوة اليومية", "الجلسات الحوارية المفتوحة", "المسابقات القرآنية الفصلية", "الأنشطة التفاعلية الجماعية", "لقاءات الإتقان مع القرّاء", "رحلات العلم لأهل القرآن"];
  const programPhotos = ["p07.jpg", "p11.jpg", "p03.jpg", "p06.jpg", "p10.jpg", "p01.jpg"];
  p.programs.headline = "كيف نقرّب الطلاب من القرآن على مدار العام";
  p.programs.lead = "برامج على مدار العام، تجمع الحفظ والفهم والتفاعل في قاعات الجامعة وساحاتها";
  p.programs.items = programNames.map((name, i) => ({ name, line: fit("حلقات يتابع فيها الطلاب حفظهم وتلاوتهم", limits.programLine), photo: photo(programPhotos[i], 0.5) }));

  p.why.headline = "حضورٌ في قلب المجتمع الطلابي وأثرٌ يبقى";
  p.why.reasons = [
    { title: "جمهور شبابي متفاعل يجمعه القرآن", text: fit("طلاب جامعة تقنية يحضرون فعالياتنا ويتابعون محتوانا", 110) },
    { title: "اسمٌ يقترن بالخير لأهل العطاء", text: fit("يرتبط اسمكم بعمل يخدم القرآن الكريم وأهله في الجامعة", 110) },
    { title: "ظهور موثّق في كل قنوات الإعلان", text: fit("نوثّق الشراكة بالصور والمنشورات وشهادة شكر رسمية", 110) },
    { title: "دعم على قدر استطاعتكم لأي فعالية", text: fit("تختارون الدور الذي يناسبكم، نقديًا أو عينيًا", 110) },
  ];

  p.perks = p.perks.map((perk) => ({ id: perk.id, text: fit(perk.text, limits.perk) }));

  const longRole = (id, name, kind, amount, extra, status) => ({ id, name, covers: fit("جوائز المراكز الأولى في المسابقة ودروع الفائزين", 80), kind, amount, perks: COMMON.concat(extra), status: status || "available" });
  p.support.headlineGeneral = "كونوا شركاء دال في رحلة القرآن مع طلاب الجامعة";
  p.support.lead = "اختاروا الدور الذي يناسبكم، نقديًا أو عينيًا، كاملًا أو بمساهمة جزئية على قدر استطاعتكم.";
  p.support.ways = [
    longRole("way-prizes", "راعي الجوائز والهدايا القيّمة للفائزين", "cash", null, ["perk-hand-prizes", "perk-thanks-post"]),
    longRole("way-honors", "راعي حفل التكريم والإعلان عن النتائج", "cash", null, ["perk-screen-logo"]),
    longRole("way-food", "راعي المأكولات والضيافة لأهل القرآن", "inkind", null, ["perk-hospitality-mention"]),
    longRole("way-coffee", "راعي القهوة والمشروبات طوال الأسبوع", "inkind", null, ["perk-hospitality-corner"]),
  ];

  p.contact.headline = "لنصنع الأثر معًا في قلب الجامعة";
  p.contact.leadGeneral = "يسعدنا أن تكونوا شركاء دال، وداعمين لمسيرة الحفظ والأثر في جامعتنا وبين طلابها.";
  p.contact.leadEvent = "يسعدنا أن تكونوا شركاء في {الفعالية}، وداعمين لمسيرة الحفظ والأثر في جامعتنا.";
  p.contact.steps = [
    { title: "تواصلوا معنا في أي وقت", text: "بالبريد الإلكتروني أو على إنستغرام، ونجيبكم خلال يومي عمل على الأكثر." },
    { title: "اختاروا دوركم على قدر عطائكم", text: "نقديًا أو عينيًا، كاملًا أو بمساهمة جزئية، في فعالية واحدة أو أكثر." },
    { title: "نوثّق الشراكة ونعلنها للجميع", text: "نؤكّد التفاصيل ونجهّز ظهوركم في الفعالية وفي منشوراتنا قبلها وبعدها." },
  ];
  p.contact.contacts = [
    { label: "البريد الإلكتروني", value: "sponsorship.team@example.com", kind: "email" },
    { label: "إنستغرام", value: "dal_htu", kind: "instagram" },
    { label: "هاتف فريق الرعاية", value: "+962 7 0000 0000", kind: "phone" },
    { label: "منسّق الرعاية", value: "اسم المنسّق", kind: "text" },
  ];

  const ev = p.events[0];
  ev.name = exact("مجلس القرآن الجامعي لأهل الحفظ", limits.eventName);
  ev.date = day("2027-06-19", "2027-07-02");
  ev.tagline = fit("مسابقة لحفظ القرآن الكريم وأسبوعٌ من الفعاليات الجامعية", limits.tagline);
  ev.lead = "أسبوعٌ من القرآن والتفاعل يجمع طلاب الجامعة على مائدة واحدة";
  ev.description = fit("مسابقة قرآنية تبدأ باختبارات الحفظ، وترافقها فعاليات دال وجلساتها وتحدياتها", limits.description);
  ev.place = "مسرح جامعة الحسين التقنية وقاعاتها، عمّان";
  ev.audience = "طلاب الجامعة وأهاليهم ومحبّو حفظ القرآن الكريم";
  ev.expectedAttendance = exact("200,000+", limits.numberValue);
  ev.phases = [
    { label: "اختبارات الحفظ والإتقان", date: day("2027-06-19", "2027-06-20") },
    { label: "أسبوع دال للأنشطة", date: day("2027-06-27", "2027-07-01") },
    { label: "حفل الختام والتكريم", date: day("2027-07-02") },
  ];
  ev.programme = [
    ["2027-06-19", "2027-06-20", "اختبارات الحفظ والإتقان"],
    ["2027-06-27", "", "انطلاق الفعاليات"],
    ["2027-06-28", "", "جلسات وتحديات قرآنية"],
    ["2027-06-29", "", "أنشطة تفاعلية جماعية"],
    ["2027-06-30", "", "لقاء القرّاء مع الطلاب"],
    ["2027-07-01", "", "يوم العطاء لأهل القرآن"],
    ["2027-07-01", "", "الأمسية القرآنية"],
    ["2027-07-02", "", "حفل الختام والتكريم"],
  ].map(([start, end, title]) => ({ date: day(start, end), title, note: "في قاعات الطابق الأول" }));
  ev.highlights = [
    { title: "لحظة الختام وتكريم أهل القرآن وحفّاظه في الجامعة", text: "حفل تكريم رسمي للفائزين بالمراكز الأولى، بحضور الطلاب وممثلي الجامعة وأهالي الفائزين." },
    { title: "لقاء القرّاء مع الطلاب", text: "جلسة مفتوحة يجيب فيها قرّاء معروفون عن أسئلة الطلاب في الحفظ والإتقان." },
    { title: "يوم العطاء لأهل القرآن", text: "يومٌ يلتقي فيه الرعاة بالطلاب، وتُعرض فيه مشاريعهم القرآنية." },
  ];
  ev.roles = [
    longRole("role-prizes", "راعي الجوائز والهدايا القيّمة", "cash", 12500, ["perk-hand-prizes", "perk-thanks-post"]),
    longRole("role-honors", "راعي حفل التكريم والإعلان", "cash", 7500, ["perk-screen-logo"]),
    longRole("role-print", "راعي الطباعة والإعلانات", "cash", 2500, []),
    longRole("role-food", "راعي المأكولات والضيافة", "inkind", null, ["perk-hospitality-mention"], "taken"),
    longRole("role-coffee", "راعي القهوة والمشروبات", "inkind", null, ["perk-hospitality-corner"]),
    longRole("role-transport", "راعي النقل والتجهيزات", "inkind", 1500, []),
  ];
  ev.budget = [
    ["جوائز المراكز الأولى", 9000],
    ["جوائز المشاركين", 3500],
    ["الدروع والشهادات", 3000],
    ["حفل التكريم", 2500],
    ["الطباعة والإعلان", 2000],
    ["تجهيز القاعات", 1000],
    ["التصوير والتوثيق", 1000],
    ["ضيافة الضيوف", 500],
  ].map(([item, amount]) => ({ item, amount }));

  const done = (id, name, start, photoFile, sponsors) => ({
    id,
    status: "done",
    name: exact(name, limits.eventName),
    date: day(start),
    after: {
      attendance: exact("120,000+", limits.numberValue),
      result: fit("لقاء عن تزكية النفس، كُرّم في ختامه الفائزون في مسابقته", 90),
      photo: photo(photoFile, 0.5),
      sponsors: sponsors.map((name) => ({ name, logo: "", public: true })),
      showInJourney: true,
    },
  });
  p.events = [
    ev,
    done("evt-done-1", "ملتقى أهل القرآن وطلاب الجامعة", "2026-10-08", "p13.jpg", ["شركة الأمل للطباعة والنشر والتوزيع"]),
    done("evt-done-2", "يوم الوفاء لأهل العلم والإتقان", "2026-12-04", "p08.jpg", ["مؤسسة العطاء لأهل القرآن", "مكتبة الإتقان"]),
    done("evt-done-3", "أمسية قرآنية على مسرح الجامعات", "2027-02-11", "p05.jpg", ["مطبعة القلم الجامعية"]),
    done("evt-done-4", "ختام حلقات القرآن لأهل الجامعة", "2027-04-22", "p02.jpg", ["مقهى الطلاب"]),
  ];

  p.export = { type: "event", eventId: ev.id, preparedFor: "اسم الجهة الراعية كما يُكتب في المراسلات الرسمية" };
  return p;
};
