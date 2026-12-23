import { test } from "node:test";
import fs from "node:fs";
import path from "node:path";
import { startTestEnv, checker, image as img } from "./helpers.js";

test("property photo galleries", async (t) => {
  const check = checker(t);
  const env = await startTestEnv(t, "gallery", {
    // A property saved before galleries existed has no gallery field.
    beforeStart: (db) =>
      db.collection("properties").insertOne({ title: "Old", price: 10, description: "x", location: "x", pic: "old.png" }),
  });
  const { call } = env;
  const onDisk = (name) => fs.existsSync(path.join(env.uploadDir, name));
  const fileCount = () => fs.readdirSync(env.uploadDir).length;

  const adminToken = (await call("POST", "/api/login", { json: { email: "admin@test.com", password: "TestAdmin123" } })).body.data.token;
  const fields = { price: "1000", description: "Test", location: "Pune" };
  const add = (form) => call("POST", "/api/add-property", { token: adminToken, form: { ...fields, pic: img(), ...form } });
  const update = (form) => call("PUT", "/api/update-property", { token: adminToken, form: { ...fields, ...form } });

  // --- Adding
  let r = await call("GET", "/api/property-list?q=Old");
  await check("an older property gets an empty gallery", r.body.data.items[0].gallery?.length === 0, JSON.stringify(r.body.data.items[0]));

  r = await add({ title: "Villa", gallery: [img("a.png"), img("b.png")] });
  await check("add with two extra photos", r.status === 200 && r.body.data.gallery.length === 2, JSON.stringify(r.body));
  const villa = r.body.data;
  await check("gallery photos get their own stored names", new Set([villa.pic, ...villa.gallery]).size === 3 && villa.gallery.every(onDisk));
  await check("gallery photos are served from /img", (await fetch(`${env.base}/img/${villa.gallery[0]}`)).status === 200);
  r = await call("GET", `/api/property/${villa._id}`);
  await check("detail returns the gallery", r.body.data.gallery.join() === villa.gallery.join());

  r = await add({ title: "Plain" });
  await check("gallery is optional", r.status === 200 && r.body.data.gallery.length === 0);
  const plain = r.body.data;

  let before = fileCount();
  r = await add({ title: "Crowded", gallery: Array.from({ length: 9 }, (_, i) => img(`${i}.png`)) });
  await check("more than 8 extra photos -> 400", r.status === 400 && r.body.message.includes("at most 8"), JSON.stringify(r.body));
  r = await add({ title: "Bad", gallery: [img("a.png"), img("notes.txt", Buffer.from("hello"), "text/plain")] });
  await check("a non-image in the gallery -> 400", r.status === 400 && r.body.message.includes("Only JPG"));
  await check("rejected adds leave no files behind", fileCount() === before, `${before} -> ${fileCount()}`);

  // --- Updating
  const [first, second] = villa.gallery;
  r = await update({ _id: villa._id, title: "Villa", gallery: img("c.png"), removeGallery: first });
  const updated = r.body.data;
  await check("update adds one photo and removes another", r.status === 200 && updated.gallery.length === 2 && updated.gallery[0] === second && !updated.gallery.includes(first), JSON.stringify(r.body));
  await check("the removed photo is deleted from disk", !onDisk(first) && onDisk(second) && onDisk(updated.gallery[1]));
  await check("the cover photo is kept", updated.pic === villa.pic && onDisk(villa.pic));

  r = await update({ _id: villa._id, title: "Villa", removeGallery: [villa.pic, plain.pic, "../index.js"] });
  await check("names outside this gallery are ignored", r.status === 200 && r.body.data.gallery.length === 2 && r.body.data.pic === villa.pic && onDisk(villa.pic) && onDisk(plain.pic));

  before = fileCount();
  r = await update({ _id: villa._id, title: "Villa", gallery: Array.from({ length: 7 }, (_, i) => img(`${i}.png`)) });
  await check("update going over 8 extra photos -> 400", r.status === 400 && r.body.message.includes("at most 8"));
  await check("a rejected update saves no files", fileCount() === before);

  r = await update({ _id: villa._id, title: "Villa", removeGallery: updated.gallery, gallery: Array.from({ length: 8 }, (_, i) => img(`${i}.png`)) });
  await check("removing photos makes room for new ones", r.status === 200 && r.body.data.gallery.length === 8, JSON.stringify(r.body));
  await check("all replaced photos are deleted", updated.gallery.every((name) => !onDisk(name)));
  const full = r.body.data;

  r = await update({ _id: villa._id, title: "Villa", pic: img("new-cover.png") });
  await check("a new cover photo keeps the gallery", r.status === 200 && r.body.data.pic !== villa.pic && r.body.data.gallery.join() === full.gallery.join() && !onDisk(villa.pic));
  const finalVilla = r.body.data;

  r = await call("PUT", "/api/update-property", { form: { _id: villa._id, title: "Villa", ...fields } });
  await check("update without login -> 401", r.status === 401);

  // --- Deleting
  const photos = [finalVilla.pic, ...finalVilla.gallery];
  await check("all 9 photos are on disk before deleting", photos.length === 9 && photos.every(onDisk));
  await call("POST", "/api/delete-property", { token: adminToken, json: { _id: villa._id } });
  await check("deleting the property deletes every photo", photos.every((name) => !onDisk(name)));

  for (const s of env.servers) {
    await check(`server on port ${s.port} logged no errors`, !/Error|error/.test(s.log.replace(/Db connected.*|Server running.*/g, "")), s.log);
  }
});
