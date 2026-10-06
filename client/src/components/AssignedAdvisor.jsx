import { useEffect, useState } from 'react';

function AssignedAdvisor({ studentId }) {
  const [advisor, setAdvisor] = useState(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const loadAdvisor = async () => {
      try {
        const response = await fetch(
          `http://localhost:5000/api/advisors/student/${studentId}`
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

    loadAdvisor();
  }, [studentId]);

  return (
    <div>
      <h2>My Advisor</h2>

      {advisor && (
        <div>
          <p>
            <strong>Name:</strong> {advisor.fullName}
          </p>

          <p>
            <strong>Email:</strong> {advisor.email}
          </p>
        </div>
      )}

      {message && <p>{message}</p>}
    </div>
  );
}

export default AssignedAdvisor;