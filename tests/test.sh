#!/bin/bash
echo "tesh.sh executing started..."

set -o xtrace

HOME=`pwd`
TEST_SCRIPT=test.sh
MVNSTATE=1

function usage()
{
    echo "
    Usage bash test.sh --input-dir /workspace/data-bucket.....
    Following are the expected input parameters. all of these are optional
    --input-dir       | -i    : input directory for test.sh
    --output-dir      | -o    : output directory for test.sh
    "
}

optspec=":hiom-:"
while getopts "$optspec" optchar; do
    case "${optchar}" in
        -)
            case "${OPTARG}" in
                input-dir)
                    val="${!OPTIND}"; OPTIND=$(( $OPTIND + 1 ))
                    INPUT_DIR=$val
                    ;;
                output-dir)
                    val="${!OPTIND}"; OPTIND=$(( $OPTIND + 1 ))
                    OUTPUT_DIR=$val
                    ;;
                mvn-opts)
                    val="${!OPTIND}"; OPTIND=$(( $OPTIND + 1 ))
                    MAVEN_OPTS=$val
                    ;;
                *)
                    usage
                    if [ "$OPTERR" = 1 ] && [ "${optspec:0:1}" != ":" ]; then
                        echo "Unknown option --${OPTARG}" >&2
                    fi
                    ;;
            esac;;
        h)
            usage
            exit 2
            ;;
        o)
            OUTPUT_DIR=$val
            ;;
        m)
            MVN_OPTS=   $val
            ;;
        i)
            INPUT_DIR=$val
            ;;
        *)
            usage
            if [ "$OPTERR" != 1 ] || [ "${optspec:0:1}" = ":" ]; then
                echo "Non-option argument: '-${OPTARG}'" >&2
            fi
            ;;
    esac
done

echo "working Directory : ${HOME}"
echo "input directory : ${INPUT_DIR}"
echo "output directory : ${OUTPUT_DIR}"
export DATA_BUCKET_LOCATION=${INPUT_DIR}

# Retrieve specific property from deployment.properties file
function get_prop {
    local prop=$(grep -w "${1}" "${INPUT_DIR}/deployment.properties" | cut -d'=' -f2)
    echo $prop
}

cat ${INPUT_DIR}/deployment.properties

PRODUCT_VERSION=$(get_prop 'ProductVersion')

if [[ -z "$PRODUCT_VERSION" ]]
then
    echo "\$ProductVersion not found in property list."
#    After merging changes to wso2/testgrid-job-configs this need to be enabled
#    exit 1
else
    PRODUCT_VERSION="-$PRODUCT_VERSION"
fi
BASE_URL=$(get_prop 'GatewayHttpsUrl')
echo $BASE_URL

export CYPRESS_BASE_URL=${BASE_URL}
echo $CYPRESS_BASE_URL;

export CYPRESS_BASE_URL=`echo $CYPRESS_BASE_URL | sed "s|8243|9443|g"`
echo $CYPRESS_BASE_URL;

######
export DEBIAN_FRONTEND=noninteractive
sudo apt-get update -y
sleep 300
sudo killall apt apt-get dpkg
sudo dpkg --configure -a
NODE_VERSION=v20.18.0
wget https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.xz
tar -xf node-${NODE_VERSION}-linux-x64.tar.xz
# Symlink Node into both /usr/bin and /usr/local/bin: a stale node may exist in
# /usr/local/bin (earlier in PATH than /usr/bin) on the Jenkins agent VM, so
# replacing only /usr/bin/node leaves the wrong binary resolvable. Prepend the
# tarball's bin dir to PATH and clear bash's command hash so the new node wins
# regardless of how the agent's PATH is laid out. Without this, npm ci runs
# under the agent's pre-existing Node 12 / npm 6 and fails to parse the npm 7+
# lockfile, leaving node_modules uninstalled (seen in Runs 25/26).
sudo rm -f /usr/bin/node /usr/bin/npm /usr/bin/npx
sudo rm -f /usr/local/bin/node /usr/local/bin/npm /usr/local/bin/npx
sudo ln -s $HOME/node-${NODE_VERSION}-linux-x64/bin/node /usr/bin/node
sudo ln -s $HOME/node-${NODE_VERSION}-linux-x64/bin/npm /usr/bin/npm
sudo ln -s $HOME/node-${NODE_VERSION}-linux-x64/bin/npx /usr/bin/npx
sudo ln -s $HOME/node-${NODE_VERSION}-linux-x64/bin/node /usr/local/bin/node
sudo ln -s $HOME/node-${NODE_VERSION}-linux-x64/bin/npm /usr/local/bin/npm
sudo ln -s $HOME/node-${NODE_VERSION}-linux-x64/bin/npx /usr/local/bin/npx
export PATH=$HOME/node-${NODE_VERSION}-linux-x64/bin:$PATH
hash -r
node -v
npm -v
# Fail fast if the resolved node is not the version we just installed, instead
# of cascading through five "command not found" errors downstream.
if [ "$(node -v)" != "${NODE_VERSION}" ]; then
    echo "ERROR: node version mismatch — expected ${NODE_VERSION}, got $(node -v)"
    echo "       which node: $(which node)"
    echo "       PATH: $PATH"
    exit 1
fi
sudo apt-get install libgtk2.0-0 libgtk-3-0 libgbm-dev libnotify-dev libgconf-2-4 libnss3 libxss1 libasound2 libxtst6 xauth xvfb -y
export LC_CTYPE="en_US.UTF-8"
cd $HOME
npm ci

export S3_SECRET_KEY=$(get_prop 's3secretKey')
export S3_ACCESS_KEY=$(get_prop 's3accessKey')
export TESTGRID_EMAIL_PASSWORD=$(get_prop 'testgridEmailPassword')
npm run delete:reportFolderHTML
npm run delete:reportFolderJUnit
npm run delete:reportFolderReport
npm run pre-test
nohup Xvfb :99 > /dev/null 2>&1 &
export DISPLAY=:99
NO_COLOR=1 npm run test
MVNSTATE_FIRST=$?
pkill Xvfb || true

# The cypress after:run callback in cypress.config.js wrote the list of failing
# specs to cypress/failed-specs.txt. Empty output here => no failures, no rerun.
FAILED_SPECS=$(node ./scripts/extract-failed-specs.js)

FLAKY_SPECS=""
MVNSTATE=$MVNSTATE_FIRST

if [ -n "$FAILED_SPECS" ]; then
    echo "===== First pass failures detected ====="
    echo "$FAILED_SPECS" | tr ',' '\n'
    echo "===== Starting rerun pass ====="

    nohup Xvfb :99 > /dev/null 2>&1 &
    export DISPLAY=:99
    NO_COLOR=1 npx cypress run --e2e --spec "$FAILED_SPECS"
    MVNSTATE_SECOND=$?
    pkill Xvfb || true

    FLAKY_SPECS="$FAILED_SPECS"
    MVNSTATE=$MVNSTATE_SECOND
fi

# Record which specs needed a rerun. post-actions.sh uploads ${OUTPUT_DIR}
# to S3 and Jenkins's emailext step picks the marker file up for the build email.
if [ -n "$FLAKY_SPECS" ]; then
    {
        echo "Flaky specs (failed on first pass, passed on rerun or still failing):"
        echo "$FLAKY_SPECS" | tr ',' '\n'
        echo ""
        echo "Final verdict: exit ${MVNSTATE}"
    } > "${OUTPUT_DIR}/flaky-specs.txt"
    echo "===== Flaky-specs marker written to ${OUTPUT_DIR}/flaky-specs.txt ====="
fi

# cypress-mochawesome-reporter's plugin already generated the merged HTML report
# in its after:run hook, so npm run report:merge / report:generate are not needed
# here (and would fail anyway because the plugin removes the .jsons folder when
# it finishes). The `node ./upload_email` call was removed because the script is
# not present in the repo and Jenkins's emailext step already sends build emails.

# When the test pass fails, ssh into the CFN-deployed APIM EC2 and stream the
# carbon logs into the Jenkins console. The CFN stack is destroyed by
# post-actions.sh shortly after this script exits, so this is the only window
# in which the per-deployment server logs can be captured. Without them, the
# 013-api-product / 022-gateway-policies intermittent failures (see
# INTERMITTENT_TEST_FAILURE_ANALYSIS_V3.md) cannot be disambiguated between
# server-side residue, deployment-state race, and a 4.7.0 FE regression.
dump_remote_carbon_logs() {
    # Resolve the host from deployment.properties. The UI pipeline writes both
    # WSO2InstanceName (=https://<public-dns>) and WSO2PublicIP. Prefer the IP —
    # it skips DNS and is one less moving part on a possibly-degraded VM.
    local wso2_ip wso2_os ssh_user key_file ssh_opts wso2_home
    wso2_ip=$(get_prop 'WSO2PublicIP')
    wso2_os=$(get_prop 'OperatingSystem')
    if [ -z "$wso2_ip" ]; then
        echo "[carbon-dump] WSO2PublicIP missing from deployment.properties — skipping."
        return 0
    fi
    case "$wso2_os" in
        Ubuntu) ssh_user=ubuntu ;;
        CentOS) ssh_user=centos ;;
        Rocky|RHEL8|RHEL9) ssh_user=rocky ;;
        *)      ssh_user=ec2-user ;;
    esac
    key_file="${INPUT_DIR}/testgrid-key.pem"

    # The integration pipeline keeps the shared SSH private key here; same one
    # we want. xtrace would otherwise echo the AWS calls — turn it off across
    # the credential-adjacent commands so the secret access key (which is in
    # deployment.properties as s3secretKey) does not get printed twice.
    set +o xtrace
    aws s3 cp 's3://integration-testgrid-resources/testgrid-key.pem' "$key_file" --quiet \
        || { echo "[carbon-dump] aws s3 cp of SSH key failed — skipping."; set -o xtrace; return 0; }
    chmod 400 "$key_file"
    set -o xtrace

    ssh_opts="-o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null \
              -o ConnectTimeout=20 -o ServerAliveInterval=15 -i ${key_file}"
    # PRODUCT_VERSION is prepended with '-' earlier in this script (see line ~87),
    # so use it directly only if it's empty fall back. Re-read from properties to
    # be safe: the CFN user-data unzips to /opt/testgrid/workspace/wso2am-${ver}.
    local prod_version
    prod_version=$(get_prop 'ProductVersion')
    [ -z "$prod_version" ] && prod_version=4.7.0
    wso2_home="/opt/testgrid/workspace/wso2am-${prod_version}"

    echo ""
    echo "===== Begin remote carbon log dump (${ssh_user}@${wso2_ip}, ${wso2_home}) ====="
    set +e

    timeout 30 ssh ${ssh_opts} "${ssh_user}@${wso2_ip}" \
        'echo "uname: $(uname -a)"; echo "uptime: $(uptime)"; echo "free:"; free -m; echo "ls logs:"; sudo ls -lh '"${wso2_home}"'/repository/logs/ 2>&1 | head -30'

    echo ""
    echo "----- wso2carbon.log (tail 5000) -----"
    timeout 120 ssh ${ssh_opts} "${ssh_user}@${wso2_ip}" \
        'sudo tail -n 5000 '"${wso2_home}"'/repository/logs/wso2carbon.log 2>&1' \
        || echo "[carbon-dump] wso2carbon.log fetch failed"

    echo ""
    echo "----- http_access_*.log (tail 2000, all handlers concatenated) -----"
    timeout 60 ssh ${ssh_opts} "${ssh_user}@${wso2_ip}" \
        'for f in '"${wso2_home}"'/repository/logs/http_access_*.log; do
             [ -e "$f" ] || continue
             echo "## $f"
             sudo tail -n 2000 "$f" 2>&1
         done' \
        || echo "[carbon-dump] http_access fetch failed"

    echo ""
    echo "----- wso2carbon-trace-messages.log (tail 1000) -----"
    timeout 60 ssh ${ssh_opts} "${ssh_user}@${wso2_ip}" \
        'sudo tail -n 1000 '"${wso2_home}"'/repository/logs/wso2carbon-trace-messages.log 2>&1' \
        || echo "[carbon-dump] trace-messages fetch failed (file may not exist on this deployment)"

    echo ""
    echo "----- audit.log (tail 500) -----"
    timeout 30 ssh ${ssh_opts} "${ssh_user}@${wso2_ip}" \
        'sudo tail -n 500 '"${wso2_home}"'/repository/logs/audit.log 2>&1' \
        || echo "[carbon-dump] audit.log fetch failed"

    echo ""
    echo "----- per-tenant logs (carbon.super publisher / devportal, tail 500 each) -----"
    timeout 60 ssh ${ssh_opts} "${ssh_user}@${wso2_ip}" \
        'for f in '"${wso2_home}"'/repository/logs/tenants/*/wso2carbon.log; do
             [ -e "$f" ] || continue
             echo "## $f"
             sudo tail -n 500 "$f" 2>&1
         done' \
        || echo "[carbon-dump] tenants fetch failed (no tenant logs on this run)"

    set -e
    echo "===== End remote carbon log dump ====="
}

if [ "${MVNSTATE}" -ne 0 ]; then
    dump_remote_carbon_logs || true
fi
######

exit $MVNSTATE