export default async function teardown() {
  const result = await fetch("http://127.0.0.1:4175/test/finish", {
    method: "POST",
    headers: { "x-fixture-key": process.env.TEST_FIXTURE_KEY! },
  });
  if (!result.ok)
    throw Error("The isolated browser database did not stop cleanly.");
}
