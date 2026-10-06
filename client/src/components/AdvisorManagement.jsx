import { useState } from 'react';

function AdvisorManagement() {
  const [email, setEmail] = useState('');
  const [advisor, setAdvisor] = useState(null);
  const [message, setMessage] = useState('');

  const [studentId, setStudentId] = useState('');
  const [advisorEmail, setAdvisorEmail] = useState('');

  // Requirement 11 - Search for advisor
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

  // Requirement 11 - Add advisor
  const handleAddAdvisor = async () => {
    if (!advisor) {
      setMessage('Please search for an advisor first');
      return;
    }

    try {
      const response = await fetch(
        'http://localhost:5000/api/advisors',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: advisor.email,
          }),
        }
      );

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

  // Requirement 12 - Remove advisor
  const handleRemoveAdvisor = async () => {
    if (!email.trim()) {
      setMessage('Please enter an advisor email');
      return;
    }

    try {
      const response = await fetch(
        'http://localhost:5000/api/advisors/remove',
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: email,
          }),
        }
      );

      const data = await response.json();

      setMessage(data.message);

      if (response.ok) {
        setAdvisor(null);
      }
    } catch (error) {
      setMessage('Unable to connect to the server');
    }
  };

  // Requirement 14 - Assign or reassign advisor
  const handleAssignAdvisor = async () => {
    setMessage('');

    if (!studentId.trim() || !advisorEmail.trim()) {
      setMessage('Student ID and advisor email are required');
      return;
    }

    try {
      const response = await fetch(
        'http://localhost:5000/api/advisors/assign',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            studentId: studentId,
            advisorEmail: advisorEmail,
          }),
        }
      );

      const data = await response.json();

      setMessage(data.message);
    } catch (error) {
      setMessage('Unable to connect to the server');
    }
  };

  return (
    <div>
      <h1>Advisor Management</h1>

      {/* Requirements 11 & 12 */}
      <div>
        <h2>Add / Remove Advisor</h2>

        <label htmlFor="advisorEmail">
          Advisor GUC Email
        </label>

        <input
          id="advisorEmail"
          type="email"
          placeholder="Enter advisor GUC email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />

        <button onClick={handleSearch}>
          Search
        </button>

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

            <button onClick={handleRemoveAdvisor}>
              Remove Advisor
            </button>
          </div>
        )}
      </div>

      <hr />

      {/* Requirement 14 */}
      <div>
        <h2>Assign Advisor to Student</h2>

        <label htmlFor="studentId">
          Student ID
        </label>

        <input
          id="studentId"
          type="text"
          placeholder="Example: 22-12345"
          value={studentId}
          onChange={(event) => setStudentId(event.target.value)}
        />

        <label htmlFor="assignAdvisorEmail">
          Advisor GUC Email
        </label>

        <input
          id="assignAdvisorEmail"
          type="email"
          placeholder="Enter advisor GUC email"
          value={advisorEmail}
          onChange={(event) => setAdvisorEmail(event.target.value)}
        />

        <button onClick={handleAssignAdvisor}>
          Assign / Reassign Advisor
        </button>
      </div>

      {/* Success/error messages */}
      {message && (
        <p>{message}</p>
      )}
    </div>
  );
}

export default AdvisorManagement;