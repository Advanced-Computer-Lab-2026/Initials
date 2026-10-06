import { useState } from 'react';

function AdvisorManagement() {
  const [email, setEmail] = useState('');
  const [advisor, setAdvisor] = useState(null);
  const [message, setMessage] = useState('');
  const [studentId, setStudentId] = useState('');
  const [advisorEmail, setAdvisorEmail] = useState('');

  // Requirement 11 - Search for an advisor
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
      setMessage(data.message);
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
            email,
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
            studentId,
            advisorEmail,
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
    <div className="advisor-page">
      <header className="advisor-header">
        <div>
          <p className="header-label">Coordinator Portal</p>

          <h1>Advisor Management</h1>

          <p>
            Manage advisors and student-advisor assignments.
          </p>
        </div>
      </header>

      <main className="advisor-content">

        {/* Requirement 11 + Requirement 12 */}
        <section className="advisor-card">
          <div className="card-heading">
            <div className="number">01</div>

            <div>
              <h2>Manage Advisor</h2>
              <p>
                Search for an advisor using their GUC email.
              </p>
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="advisorEmail">
              Advisor GUC Email
            </label>

            <div className="search-row">
              <input
                id="advisorEmail"
                type="email"
                placeholder="advisor@guc.edu.eg"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />

              <button
                className="primary-button"
                onClick={handleSearch}
              >
                Search
              </button>
            </div>
          </div>

          {advisor && (
            <div className="advisor-result">

              <div className="advisor-avatar">
                {advisor.fullName?.charAt(0).toUpperCase()}
              </div>

              <div className="advisor-info">
                <span>Advisor Found</span>

                <h3>{advisor.fullName}</h3>

                <p>{advisor.email}</p>
              </div>

              <div className="advisor-actions">
                <button
                  className="primary-button"
                  onClick={handleAddAdvisor}
                >
                  Add Advisor
                </button>

                <button
                  className="secondary-button"
                  onClick={handleRemoveAdvisor}
                >
                  Remove
                </button>
              </div>

            </div>
          )}
        </section>

        {/* Requirement 14 */}
        <section className="advisor-card">
          <div className="card-heading">
            <div className="number">02</div>

            <div>
              <h2>Assign Advisor</h2>

              <p>
                Assign or reassign an advisor to an advising student.
              </p>
            </div>
          </div>

          <div className="assignment-grid">

            <div className="form-group">
              <label htmlFor="studentId">
                Student ID
              </label>

              <input
                id="studentId"
                type="text"
                placeholder="22-12345"
                value={studentId}
                onChange={(event) =>
                  setStudentId(event.target.value)
                }
              />
            </div>

            <div className="form-group">
              <label htmlFor="assignAdvisorEmail">
                Advisor GUC Email
              </label>

              <input
                id="assignAdvisorEmail"
                type="email"
                placeholder="advisor@guc.edu.eg"
                value={advisorEmail}
                onChange={(event) =>
                  setAdvisorEmail(event.target.value)
                }
              />
            </div>

          </div>

          <button
            className="primary-button assign-button"
            onClick={handleAssignAdvisor}
          >
            Assign / Reassign Advisor
          </button>
        </section>

        {message && (
          <div className="status-message">
            {message}
          </div>
        )}

      </main>
    </div>
  );
}

export default AdvisorManagement;