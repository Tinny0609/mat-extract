async function test() {
  try {
    const res = await fetch('http://localhost:5174/api/prompts');
    console.log('Status:', res.status);
    console.log('OK:', res.ok);
    console.log('Status text:', res.statusText);
    const text = await res.text();
    console.log('Text length:', text.length);
    console.log('First 200 chars:', text.substring(0, 200));
    try {
      const json = JSON.parse(text);
      console.log('JSON success:', !!json);
      console.log('Has data:', !!json.data);
      console.log('Has prompts:', !!json.prompts);
    } catch (e) {
      console.log('JSON parse error:', e.message);
    }
  } catch (e) {
    console.log('Fetch error:', e.message);
  }
}
test();
