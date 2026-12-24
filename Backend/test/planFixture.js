// A home plan as Claude would send it, for the AI Home Planner's API and
// browser tests: a 4 BHK house on a 30 x 40 ft east-facing plot, with a
// ground and a first floor.
//
// Ground floor (front, the road, first):        First floor:
//   row 1, 10 ft: parking 16 | garden 14          terrace 30
//   row 2, 14 ft: living 18 | puja 4 / stairs 10   master bedroom 18 | balcony 4 / stairs 10
//   row 3, 16 ft: bedroom 11 / bath 5 | dining 9 / bath 7 (11 wide) | kitchen 8
//                                                 bath 6 / kids' bedroom 10 (18) | passage 4 | guest bedroom 11 / bath 5 (8)
export const PLAN_FORM = {
  kind: "plot",
  width: "30",
  depth: "40",
  facing: "east",
  floors: "2",
  bedrooms: "4",
  bathrooms: "4",
  extras: ["parking", "puja"],
  style: "modern",
  budget: "standard",
  vastu: "true",
  notes: "Parents need a bedroom on the ground floor.",
};

const room = (type, name, depth, door = "none") => ({ type, name, depth, door });
const cell = (width, ...rooms) => ({ width, rooms });
const row = (depth, ...cells) => ({ depth, cells });

export const goodPlan = () => ({
  title: "4 BHK east-facing home on a 30 x 40 plot",
  summary:
    "The ground floor keeps the living room, dining and kitchen together with the parents' bedroom at the back. The first floor has three bedrooms around the staircase, and parking and a small garden fill the front.",
  entrance: "Living room",
  floors: [
    {
      rows: [
        row(10, cell(16, room("parking", "Car parking", 10)), cell(14, room("garden", "Front garden", 10))),
        row(14, cell(18, room("living", "Living room", 14, "front")), cell(12, room("puja", "Puja room", 4, "left"), room("staircase", "Staircase", 10, "left"))),
        row(
          16,
          cell(11, room("bedroom", "Parents' bedroom", 11, "front"), room("bathroom", "Attached bathroom", 5, "front")),
          cell(11, room("dining", "Dining", 9, "front"), room("bathroom", "Common bathroom", 7, "front")),
          cell(8, room("kitchen", "Kitchen", 16, "left"))
        ),
      ],
    },
    {
      rows: [
        row(10, cell(30, room("terrace", "Front terrace", 10))),
        row(14, cell(18, room("bedroom", "Master bedroom", 14, "right")), cell(12, room("balcony", "Balcony", 4, "back"), room("staircase", "Staircase", 10))),
        row(
          16,
          cell(18, room("bathroom", "Master bathroom", 6, "front"), room("bedroom", "Kids' bedroom", 10, "right")),
          cell(4, room("passage", "Passage", 16, "front")),
          cell(8, room("bedroom", "Guest bedroom", 11, "left"), room("bathroom", "Guest bathroom", 5, "front"))
        ),
      ],
    },
  ],
  vastu: [
    "The puja room is in the north-east, the most auspicious corner.",
    "The parents' bedroom is in the south-west, as Vastu suggests for the head of the family.",
    "The kitchen is in the north-west, the second-best place for it.",
    "The staircase is on the north side; Vastu prefers the south or west, so keep it light and uncluttered.",
  ],
  interior: [
    {
      room: "Living room",
      colors: [
        { name: "Warm white", hex: "#F4EFE6" },
        { name: "Sage green", hex: "#9CAF88" },
        { name: "Teak", hex: "#8B5A2B" },
      ],
      flooring: "Large matte vitrified tiles",
      furniture: "L-shaped sofa, low TV unit, round centre table",
      tip: "Keep the wall opposite the entrance light so the room feels bigger.",
    },
    {
      room: "Master bedroom",
      colors: [
        { name: "Soft grey", hex: "#D9D9D6" },
        { name: "Dusty blue", hex: "#7A9CC6" },
      ],
      flooring: "Engineered wood",
      furniture: "King bed with storage, sliding wardrobe",
      tip: "Blackout curtains on the east window keep early sun out.",
    },
    {
      room: "Kitchen",
      colors: [
        { name: "White", hex: "#ffffff" },
        { name: "Olive", hex: "#708238" },
        { name: "Sky", hex: "blue" },
      ],
      flooring: "Anti-skid ceramic tiles",
      furniture: "L-shaped counter with a quartz top, tall pantry unit",
      tip: "Put the sink under the window for light while you work.",
    },
  ],
  notes: [
    "The photo shows a flat, open plot with the road in front.",
    "Check the setbacks your city requires before you finalise the plan.",
  ],
});

// A 2 BHK flat, 25 x 40 ft, on one floor: no open areas, a balcony at the
// back. It has a Vastu tip even when Vastu was not asked for.
export const flatPlan = () => ({
  title: "2 BHK north-facing flat",
  summary: "A compact flat.",
  entrance: "Living room",
  floors: [
    {
      rows: [
        { depth: 12, cells: [{ width: 15, rooms: [{ type: "living", name: "Living room", depth: 12, door: "front" }] }, { width: 10, rooms: [{ type: "kitchen", name: "Kitchen", depth: 12, door: "left" }] }] },
        { depth: 4, cells: [{ width: 25, rooms: [{ type: "passage", name: "Passage", depth: 4, door: "front" }] }] },
        {
          depth: 24,
          cells: [
            { width: 13, rooms: [{ type: "bedroom", name: "Master bedroom", depth: 13, door: "front" }, { type: "bathroom", name: "Attached bathroom", depth: 6, door: "front" }, { type: "balcony", name: "Balcony", depth: 5, door: "front" }] },
            { width: 12, rooms: [{ type: "bedroom", name: "Second bedroom", depth: 16, door: "front" }, { type: "bathroom", name: "Common bathroom", depth: 8, door: "front" }] },
          ],
        },
      ],
    },
  ],
  vastu: ["A tip nobody asked for."],
  interior: [],
  notes: [],
});
