import { useState } from 'react';

function AdvisorManagement() {
  const [email, setEmail] = useState('');
  const [advisor, setAdvisor] = useState(null);
  const [message, setMessage] = useState('');

  const handleSearch = async () => {
    setMessage('');
    setAdvisor(null);

    if (!email.trim()) {
      setMessage('Please enter an advisor email');
      return;
    }

    try {
      const response = await fetch(
        `http://localhost:5000/api/advisors/search?email=${encodeURIComponent(email)}`
      );

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message);
        return;
      }

      setAdvisor(data.advisor);
    } catch (error) {
      setMessage('Unable to connect to the server');
    }
  };

  const handleAddAdvisor = async () => {
    try {
      const response = await fetch('http://localhost:5000/api/advisors', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: advisor.email,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setMessage(data.message);
        return;
      }

      setMessage('Advisor added successfully');
    } catch (error) {
      setMessage('Unable to connect to the server');
    }
  };

  return (
    <div>
      <h1>Advisor Management</h1>

      <label htmlFor="advisorEmail">Advisor GUC Email</label>

      <input
        id="advisorEmail"
        type="email"
        placeholder="Enter advisor GUC email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />

      <button onClick={handleSearch}>Search</button>

      {advisor && (
        <div>
          <p>
            <strong>Name:</strong> {advisor.fullName}
          </p>

          <p>
            <strong>Email:</strong> {advisor.email}
          </p>

          <button onClick={handleAddAdvisor}>
            Add Advisor
          </button>
        </div>
      )}

      {message && <p>{message}</p>}
    </div>
  );
}

export default AdvisorManagement;