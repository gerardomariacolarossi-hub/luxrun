const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { Resend } = require('resend');

const resend = new Resend(process.env.RESEND_API_KEY);
const AIRTABLE_TOKEN = process.env.AIRTABLE_TOKEN;
const AIRTABLE_BASE = process.env.AIRTABLE_BASE_ID;

module.exports.config = { api: { bodyParser: false } };

async function getRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function wallTime(v) {
  // Airtable returns Start Time as a full date-time (e.g. 2026-11-08T10:00:00.000Z).
  // The digits are the time typed in Airtable (the field is kept in GMT), so we just keep HH:MM.
  const m = String(v || '').match(/(\d{1,2}):(\d{2})/);
  return m ? m[1].padStart(2, '0') + ':' + m[2] : '10:00';
}

// Turns 2026-12-05 into "Saturday 5 December 2026".
function prettyDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(iso || '');
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

async function airtableFetch(path, options = {}) {
  const res = await fetch(`https://api.airtable.com/v0/${AIRTABLE_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${AIRTABLE_TOKEN}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  return res.json();
}

function confirmationEmail(meta, sessionDate, time, cancelUrl) {
  const people = parseInt(meta.people) || 1;
  return `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:32px">
      <h1 style="font-size:24px;font-weight:700;margin-bottom:8px">You're in, ${meta.firstName}!</h1>
      <p style="color:#555;line-height:1.7;margin-bottom:24px">Your spot on the Luxembourg City Running Tour is confirmed.</p>
      <div style="background:#F7F6F1;border-radius:12px;padding:20px;margin-bottom:24px">
        <p style="margin:0 0 8px"><strong>Date:</strong> ${prettyDate(sessionDate)}</p>
        <p style="margin:0 0 8px"><strong>Meeting time:</strong> ${time}</p>
        <p style="margin:0 0 8px"><strong>Participants:</strong> ${meta.people}</p>
        <p style="margin:0 0 8px"><strong>Start:</strong> Coque Sports Centre, Kirchberg (<a href="https://www.google.com/maps/search/?api=1&query=49.624222,6.15575" style="color:#18180F">open in Maps</a>)</p>
        <p style="margin:0 0 8px"><strong>Finish:</strong> Place de la Constitution (<a href="https://www.google.com/maps/search/?api=1&query=49.608972,6.129194" style="color:#18180F">open in Maps</a>)</p>
        <p style="margin:0 0 8px"><strong>Food allergies:</strong> ${meta.allergies || 'None'}</p>
        ${meta.earphones === 'true' ? `<p style="margin:0"><strong>Earphones:</strong> Rental included (${people} pair${people > 1 ? 's' : ''})</p>` : ''}
      </div>
      <p style="color:#555;line-height:1.7;margin-bottom:16px"><strong>How it goes:</strong> plan about 1h15 to 1h30 in total. We start with a warm-up and a short briefing, then run about 6 km in around 40 minutes at an easy pace adapted to the group, and finish with a stop at the finish line. The audio is in English.</p>
      <p style="color:#555;line-height:1.7;margin-bottom:16px"><strong>Important:</strong> The day before your tour you will receive a separate email with your personal QR code. Download the app in advance. It works fully offline via GPS, no internet needed during the run.</p>
      <div style="background:#F0FAE0;border-radius:12px;padding:18px;margin-bottom:20px;border:1px solid #C8E88A">
        <p style="margin:0 0 6px;font-weight:600;color:#18180F">A post-run kit is waiting for you at the finish line.</p>
        <p style="margin:0;font-size:14px;color:#3B3B30">We have prepared a little surprise to celebrate the end of your run.</p>
      </div>
      <div style="background:#F7F6F1;border-radius:12px;padding:18px;margin-bottom:20px">
        <p style="margin:0 0 10px;font-weight:600;color:#18180F">What to bring:</p>
        <p style="margin:0 0 4px;font-size:14px;color:#3B3B30">Running shoes and comfortable sportswear</p>
        <p style="margin:0 0 4px;font-size:14px;color:#3B3B30">Earphones, essential for the audio experience</p>
        <p style="margin:0 0 4px;font-size:14px;color:#3B3B30">Fully charged phone with the app set up in advance</p>
        <p style="margin:0 0 4px;font-size:14px;color:#3B3B30">Visible or reflective sportswear</p>
        <p style="margin:0;font-size:14px;color:#3B3B30">Headlamp if running in autumn or winter</p>
      </div>
      <p style="color:#555;line-height:1.7;margin-bottom:16px">Please arrive 5 minutes before the start time and look for the LuxRun guide. The finish is in the city centre, with free tram and bus connections back to Kirchberg, so we recommend travelling light. Coming by car? The Coque has a paid car park: check its closing time, as you will need to come back from the finish to collect your car.</p>
      <p style="color:#555;line-height:1.7;margin-bottom:24px">Questions? Just reply to this email or write to <a href="mailto:luxrun.tours@outlook.com" style="color:#18180F">luxrun.tours@outlook.com</a>.</p>
      <a href="${cancelUrl}" style="display:inline-block;background:#18180F;color:#fff;padding:12px 24px;border-radius:100px;font-size:14px;font-weight:600;text-decoration:none">Cancel booking</a>
      <p style="color:#999;font-size:13px;margin-top:12px">Free cancellation up to 24 hours before the tour.</p>
      <hr style="border:none;border-top:1px solid #E0E0E0;margin:24px 0">
      <p style="color:#999;font-size:12px">2026 LuxRun. Luxembourg City.</p>
    </div>`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const sig = req.headers['stripe-signature'];
  let event;
  try {
    const rawBody = await getRawBody(req);
    event = stripe.webhooks.constructEvent(rawBody, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature error:', err.message);
    return res.status(400).json({ error: `Webhook Error: ${err.message}` });
  }

  if (event.type !== 'checkout.session.completed') {
    return res.status(200).json({ received: true });
  }

  const session = event.data.object;
  const meta = session.metadata;
  const token = Math.random().toString(36).substring(2) + Date.now().toString(36);
  const cancelUrl = `${process.env.SITE_URL}/?cancel=${token}`;
  const sessionDate = meta.date;

  try {
    const allSessions = await airtableFetch('/Sessions');
    const airtableSession = allSessions.records?.find((r) => r.fields['Date'] === sessionDate);
    const time = airtableSession ? wallTime(airtableSession.fields['Start Time']) : (meta.time || '10:00');

    const saveParticipant = airtableFetch('/Participants', {
      method: 'POST',
      body: JSON.stringify({
        fields: {
          'Full Name': `${meta.firstName} ${meta.lastName}`,
          Email: meta.email,
          'Tour Date': sessionDate,
          'Number of People': parseInt(meta.people),
          'Food Allergies': meta.allergies,
          'Earphone Rental': meta.earphones === 'true',
          'Payment Confirmed': true,
          'Cancellation Token': token,
          'Stripe Payment Intent': session.payment_intent,
        },
      }),
    });

    const updateSpots = airtableSession
      ? airtableFetch(`/Sessions/${airtableSession.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            fields: {
              'Booked Spots': (airtableSession.fields['Booked Spots'] || 0) + parseInt(meta.people),
            },
          }),
        })
      : Promise.resolve(null);

    await Promise.all([saveParticipant, updateSpots]);

    await Promise.all([
      resend.emails
        .send({
          from: 'LuxRun <onboarding@resend.dev>',
          to: meta.email,
          reply_to: 'luxrun.tours@outlook.com',
          subject: 'Your LuxRun booking is confirmed!',
          html: confirmationEmail(meta, sessionDate, time, cancelUrl),
        })
        .catch((err) => console.error('Participant email error:', err)),
      resend.emails
        .send({
          from: 'LuxRun <onboarding@resend.dev>',
          to: process.env.ORGANIZER_EMAIL,
          subject: `New booking: ${prettyDate(sessionDate)}`,
          html: `
            <div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:32px">
              <h2 style="font-size:20px;margin-bottom:16px">New booking received</h2>
              <p><strong>Name:</strong> ${meta.firstName} ${meta.lastName}</p>
              <p><strong>Email:</strong> ${meta.email}</p>
              <p><strong>Date:</strong> ${prettyDate(sessionDate)} at ${time}</p>
              <p><strong>Participants:</strong> ${meta.people}</p>
              <p><strong>Allergies:</strong> ${meta.allergies}</p>
              <p><strong>Earphones:</strong> ${meta.earphones === 'true' ? 'Yes' : 'No'}</p>
              <p><strong>Amount paid:</strong> EUR ${(session.amount_total / 100).toFixed(2)}</p>
            </div>`,
        })
        .catch((err) => console.error('Organizer email error:', err)),
    ]);
  } catch (err) {
    console.error('Webhook processing error:', err);
  }

  return res.status(200).json({ received: true });
};
